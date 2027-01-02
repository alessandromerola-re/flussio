import { heldDeposit, operators, protectPaidMonths } from './rentalReceipts.js';
import { fail, identifier } from './rentalRegistry.js';

// ISO calendar strings avoid shifting an Italian business date across midnight.
function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01') fail('RENTAL_PERIOD');
  const d = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) fail('RENTAL_PERIOD');
  return value;
}

function month(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) fail('RENTAL_PERIOD');
  return date(value + '-01');
}

function money(value, allowZero = false) {
  if (!['string','number'].includes(typeof value)) fail('RENTAL_AMOUNT');
  const amount = String(value).trim().replace(',', '.');
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount) || (!allowZero && Number(amount) === 0)) fail('RENTAL_AMOUNT');
  const [whole, fraction = ''] = amount.split('.');
  return Number(whole) + '.' + fraction.padEnd(2, '0');
}

// A link between properties has no effect on a lease. Only explicit members
// of a pricing plan participate. Never infer a split for a global rent.
export function priceContract(mode, members, amount) {
  if (!Array.isArray(members) || !members.length) fail('RENTAL_INVALID');
  const ids=new Set();
  const units=members.map(member=>{
    const property_id=identifier(member?.property_id);
    if (ids.has(property_id)) fail('RENTAL_INVALID');
    ids.add(property_id);
    if (mode==='total') {
      if (member.amount!=null) fail('RENTAL_AMOUNT');
      return {property_id};
    }
    if (mode!=='components' || amount!=null) fail('RENTAL_INVALID');
    return {property_id, amount:money(member.amount)};
  });
  const cents=units.reduce((sum,u)=>sum+Number((u.amount || '0').replace('.','')),0);
  if (!Number.isSafeInteger(cents)) fail('RENTAL_AMOUNT');
  const monthly_rent=mode==='total' ? money(amount) :
    money(String(Math.floor(cents/100))+'.'+String(cents%100).padStart(2,'0'));
  return {mode,units,monthly_rent};
}

function count(value) {
  if (value == null || value === '') return 0;
  if (!['string','number'].includes(typeof value) || !/^\d{1,3}$/.test(String(value))) fail('RENTAL_EQUIPMENT');
  return Number(value);
}

function equipment(body) {
  const values = body.plates ?? [];
  if (!Array.isArray(values) || values.length > 30) fail('RENTAL_EQUIPMENT');
  const plates = values.map(v => {
    if (typeof v !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9 -]{0,19}$/.test(v.trim())) fail('RENTAL_EQUIPMENT');
    return v.trim().toUpperCase().replace(/ +/g, ' ');
  });
  return { plates: [...new Set(plates)], keys_given: count(body.keys_given), remotes_given: count(body.remotes_given),
    deposit: money(body.deposit == null || body.deposit === '' ? 0 : body.deposit, true) };
}

function period(start, end, first) {
  const start_date = date(start);
  const end_date = end == null || end === '' ? null : date(end);
  const first_due = month(first || start_date.slice(0, 7));
  if (first_due.slice(0, 7) < start_date.slice(0, 7) ||
      (end_date && (end_date < start_date || first_due > end_date))) fail('RENTAL_PERIOD');
  return { start_date, end_date, first_due };
}

// Called both when rendering the available actions and inside the write transaction.
// With multiple global admins a single named user must be configured explicitly.
export async function adjustmentUserId(db) {
  const selected = process.env.RENTAL_ADJUSTMENT_USER_ID?.trim();
  const { rows } = await db.query(`SELECT id FROM users WHERE is_active AND is_super_admin
    AND ($1::text IS NULL OR id::text=$1) LIMIT 2`,[selected || null]);
  return rows.length === 1 ? rows[0].id : null;
}

export async function canAdjust(db, user) {
  return !!user?.is_super_admin && await adjustmentUserId(db) === Number(user.user_id);
}

async function lockUnit(db, company, property, requireActive) {
  const result = await db.query(`SELECT p.is_active FROM rental_units u
    JOIN properties p ON p.company_id=u.company_id AND p.id=u.property_id
    WHERE u.company_id=$1 AND u.property_id=$2 FOR UPDATE OF u`, [company,property]);
  if (!result.rowCount || (requireActive && !result.rows[0].is_active)) fail('RENTAL_UNIT_UNAVAILABLE', 409);
}

// Serializing on the unit before this query prevents simultaneous double booking.
// Full months apply also to contracts that start or end partway through a month.
async function checkOverlap(db, company, property, dates, id = null) {
  const other = await db.query(`SELECT 1 FROM contracts WHERE company_id=$1 AND property_id=$2
    AND id IS DISTINCT FROM $5::integer
    AND (end_date IS NULL OR end_date >= date_trunc('month',$3::date::timestamp)::date)
    AND (start_date IS NULL OR $4::date IS NULL OR start_date <
         date_trunc('month',$4::date::timestamp) + interval '1 month') LIMIT 1`,
  [company, property, dates.start_date, dates.end_date, id]);
  if (other.rowCount) fail('RENTAL_OVERLAP', 409);
}

async function create(db, company, body) {
  const property = identifier(body.property_id);
  const tenant = identifier(body.tenant_id);
  const dates = period(body.start_date, body.end_date, body.first_due);
  // Multi-unit posting must wait for per-unit occupancy and settlement checks.
  if (body.units!=null || body.rent_mode!=null) fail('RENTAL_INVALID');
  const {monthly_rent:rent}=priceContract('total',[{property_id:property}],body.monthly_rent);
  const items = equipment(body);
  await lockUnit(db, company, property, true);
  const party = await db.query(`SELECT 1 FROM rental_parties WHERE company_id=$1
    AND id=$2 AND role IN ('tenant','both') FOR SHARE`, [company,tenant]);
  if (!party.rowCount) fail('RENTAL_TENANT');
  await checkOverlap(db, company, property, dates);
  const { rows: [contract] } = await db.query(`INSERT INTO contracts
    (company_id,property_id,start_date,end_date,monthly_rent,deposit) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
  [company,property,dates.start_date,dates.end_date,rent,items.deposit]);
  await db.query(`INSERT INTO rental_terms
    (company_id,contract_id,property_id,tenant_id,first_due,plates,keys_given,remotes_given)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
  [company,contract.id,property,tenant,dates.first_due,items.plates,items.keys_given,items.remotes_given]);
  return { entityType: 'rental_contract', entityId: contract.id, action: 'rental.create',
    meta: { revision: 1, property_id: property, tenant_id: tenant, monthly_rent: rent, ...dates, ...items } };
}

async function changePrice(db, company, old, body, privileged) {
  const kind = body.action;
  if ((kind === 'exception' || body.remove === true) && !privileged) fail('RENTAL_RESTRICTED', 403);
  const when = month(body.month);
  if (when < old.first_due || (old.end_date && when > old.end_date)) fail('RENTAL_PERIOD');
  const params = [company, old.id, when, kind];
  const { rows: [prices] } = await db.query(`SELECT
    (SELECT amount FROM rental_prices WHERE company_id=$1 AND contract_id=$2 AND month=$3 AND kind=$4) AS existing,
    (SELECT amount FROM rental_prices WHERE company_id=$1 AND contract_id=$2 AND month<=$3 AND kind='rate'
      ORDER BY month DESC LIMIT 1) AS baseline,
    (SELECT amount FROM rental_prices WHERE company_id=$1 AND contract_id=$2 AND month>$3 AND kind='rate'
      ORDER BY month LIMIT 1) AS following`, params);
  const previous = prices.existing ?? prices.baseline ?? old.monthly_rent;
  if (body.remove === true) {
    if (prices.existing == null) fail('RENTAL_STALE', 409);
    await db.query('DELETE FROM rental_prices WHERE company_id=$1 AND contract_id=$2 AND month=$3 AND kind=$4', params);
    return { month: body.month, before: previous, after: null };
  }
  const amount = money(body.amount, kind === 'exception');
  if (kind === 'rate' && !privileged && (Number(amount) <= Number(previous) ||
      (prices.following !== null && Number(amount) >= Number(prices.following)))) fail('RENTAL_INCREASE');
  await db.query(`INSERT INTO rental_prices(company_id,contract_id,month,kind,amount) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT(company_id,contract_id,month,kind) DO UPDATE SET amount=EXCLUDED.amount`, [...params,amount]);
  return { month: body.month, before: previous, after: amount };
}

export async function saveContract(db, company, id, body, user) {
  if (!(await operators(db,company,user)).can_manage_contracts) fail('RENTAL_RESTRICTED',403);
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail('RENTAL_INVALID');
  if (!id) return create(db, company, body);
  if (!['rate','exception','details','term'].includes(body.action)) fail('RENTAL_INVALID');
  if (typeof body.reason !== 'string' || !body.reason.trim() || body.reason.length > 300 ||
      body.reason.includes('\0')) fail('RENTAL_REASON');
  const { rows: [old] } = await db.query(`SELECT c.id,c.property_id,c.start_date::text,c.end_date::text,
    c.monthly_rent,c.deposit,r.first_due::text,r.plates,r.keys_given,r.remotes_given,r.revision
    FROM rental_terms r JOIN contracts c ON c.company_id=r.company_id AND c.id=r.contract_id
    WHERE r.company_id=$1 AND r.contract_id=$2 FOR UPDATE OF r,c`, [company,id]);
  if (!old) fail('NOT_FOUND', 404);
  if (old.revision !== body.revision) fail('RENTAL_STALE', 409);
  let changes;
  if (body.action === 'term') {
    if (!Object.hasOwn(body, 'end_date')) fail('RENTAL_PERIOD');
    const dates = period(old.start_date, body.end_date, old.first_due.slice(0,7));
    await lockUnit(db, company, old.property_id, false);
    await checkOverlap(db, company, old.property_id, dates, id);
    const later = await db.query('SELECT 1 FROM rental_prices WHERE company_id=$1 AND contract_id=$2 AND month>$3::date LIMIT 1',
      [company,id,dates.end_date]);
    if (later.rowCount) fail('RENTAL_LATER_PRICE', 409);
    await db.query('UPDATE contracts SET end_date=$3 WHERE company_id=$1 AND id=$2', [company,id,dates.end_date]);
    changes = { before: old.end_date, after: dates.end_date };
  } else if (body.action === 'details') {
    const next = equipment({ ...old, ...body });
    if (Math.round(Number(next.deposit)*100) < await heldDeposit(db,company,id)) fail('RENTAL_DEPOSIT_LIMIT',409);
    const { deposit, plates, keys_given, remotes_given } = old;
    changes = { before: { deposit, plates, keys_given, remotes_given }, after: next };
    await db.query('UPDATE contracts SET deposit=$3 WHERE company_id=$1 AND id=$2',[company,id,next.deposit]);
    await db.query(`UPDATE rental_terms SET plates=$3,keys_given=$4,remotes_given=$5
      WHERE company_id=$1 AND contract_id=$2`, [company,id,next.plates,next.keys_given,next.remotes_given]);
  } else {
    changes = await changePrice(db, company, old, body, await canAdjust(db, user));
  }
  if (body.action !== 'details') await protectPaidMonths(db,company,id);
  await db.query('UPDATE rental_terms SET revision=revision+1 WHERE company_id=$1 AND contract_id=$2', [company,id]);
  return { entityType: 'rental_contract', entityId: id, action: 'rental.' + body.action,
    meta: { revision: old.revision + 1, reason: body.reason.trim(), ...changes } };
}
