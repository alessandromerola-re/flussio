import { randomInt } from 'node:crypto';
import { fail, identifier } from './rentalRegistry.js';
import { writeAuditLog } from './audit.js';

// Resolve aliases within the company. Never expose another user's full login in the public copy.
export const operatorNameSql = `COALESCE(o.display_name,
  NULLIF(initcap(regexp_replace(split_part(u.email,'@',1),'[._-]+',' ','g')),''), 'Utente #' || u.id)`;

const eligible = `FROM users u LEFT JOIN user_companies uc ON uc.user_id=u.id AND uc.company_id=$1
  LEFT JOIN rental_operators o ON o.company_id=$1 AND o.user_id=u.id
  WHERE u.is_active AND (
    (uc.is_active AND uc.access_scope <> 'finance' AND uc.role IN ('operatore','editor','admin')) OR
    (u.company_id=$1 AND u.role IN ('operatore','editor','admin')
      AND NOT EXISTS (SELECT 1 FROM user_companies m WHERE m.user_id=u.id))
    OR (u.is_super_admin AND u.id=$2))`;

export async function operators(db, company, user) {
  const { rows } = await db.query(`SELECT u.id, ${operatorNameSql} AS name,
    u.is_super_admin OR COALESCE(o.enabled,false) AS enabled,
    u.is_super_admin OR COALESCE(o.edit_contacts,false) AS edit_contacts,
    COALESCE(uc.access_scope='real_estate',false) AS rentals_only,
    (uc.access_scope='real_estate' AND COALESCE(o.view_statements,false)) IS TRUE AS view_statements,
    u.is_super_admin OR COALESCE(o.manage_contracts,false) AS manage_contracts, u.is_super_admin AS manager
    ${eligible} AND (u.id=$2 OR $3) ORDER BY name,u.id`, [company,user.user_id,!!user.is_super_admin]);
  const me = rows.find(o => o.id === Number(user.user_id));
  return { operator_id: Number(user.user_id), can_collect: !!me?.enabled,
    can_view_statements: !!me?.view_statements,
    can_edit_contacts: !!me?.edit_contacts, can_manage_contracts: !!me?.manage_contracts, manage_cash: !!user.is_super_admin, operators: rows };
}

export async function saveOperator(db, company, id, body, user) {
  if (!user.is_super_admin) fail('RENTAL_RESTRICTED',403);
  const name = body?.name;
  if (typeof name !== 'string' || !name.trim() || name.length>100 || /[\x00-\x1f]/.test(name) ||
      typeof body.enabled !== 'boolean' ||
      (body.view_statements !== undefined && typeof body.view_statements !== 'boolean') ||
      (body.edit_contacts !== undefined && typeof body.edit_contacts !== 'boolean') ||
      (body.manage_contracts !== undefined && typeof body.manage_contracts !== 'boolean')) fail('RENTAL_INVALID');
  const op = (await operators(db,company,user)).operators.find(o => o.id===id);
  if (!op) fail('NOT_FOUND',404);
  if (body.view_statements && !op.rentals_only) fail('RENTAL_INVALID');
  const enabled = op.manager || body.enabled;
  const view_statements = body.view_statements ?? op.view_statements;
  const edit_contacts = op.manager || (body.edit_contacts ?? op.edit_contacts);
  const manage_contracts = op.manager || (body.manage_contracts ?? op.manage_contracts);
  await db.query(`INSERT INTO rental_operators(company_id,user_id,display_name,enabled,manage_contracts,edit_contacts,view_statements) VALUES ($1,$2,$3,$4,$5,$6,$7)
    ON CONFLICT(company_id,user_id) DO UPDATE SET display_name=EXCLUDED.display_name, enabled=EXCLUDED.enabled,
      manage_contracts=EXCLUDED.manage_contracts, edit_contacts=EXCLUDED.edit_contacts,view_statements=EXCLUDED.view_statements`,
  [company,id,name.trim(),!op.manager && enabled,!op.manager && manage_contracts,!op.manager && edit_contacts,view_statements]);
  return { entityType:'rental_operator', entityId:id, action:'rental.operator',
    meta:{ before:{ name:op.name,enabled:op.enabled,manage_contracts:op.manage_contracts,edit_contacts:op.edit_contacts,view_statements:op.view_statements },
      after:{ name:name.trim(),enabled,manage_contracts,edit_contacts,view_statements } } };
}

// Single source of truth for receipts and future contract changes. Never trust a client total.
export const priceAt = `COALESCE((SELECT f.amount FROM rental_prices f
  WHERE f.company_id=c.company_id AND f.contract_id=c.id AND
    ((f.kind='exception' AND f.month=m.month) OR (f.kind='rate' AND f.month<=m.month))
  ORDER BY (f.kind='exception') DESC,f.month DESC LIMIT 1),c.monthly_rent)`;

export async function protectPaidMonths(db, company, contract) {
  const result = await db.query(`SELECT 1 FROM rental_paid_months m
    JOIN contracts c ON c.company_id=m.company_id AND c.id=m.contract_id
    WHERE m.company_id=$1 AND m.contract_id=$2
      AND (m.month>c.end_date OR m.amount IS DISTINCT FROM ${priceAt}) LIMIT 1`, [company,contract]);
  if (result.rowCount) fail('RENTAL_PAID_LOCKED',409);
}

export async function newCode(db, year, {outflow=false}={}) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt=0; attempt<4; attempt++) {
    const group = (length=4) => Array.from({length}, () => alphabet[randomInt(alphabet.length)]).join('');
    const code = outflow ? year+'-'+group(10) : [year, group(), group()].join('-');
    if (!(await db.query('SELECT 1 FROM rental_receipts WHERE code=$1',[code])).rowCount) return code;
  }
  fail('RENTAL_RETRY',409);
}

// Count outstanding deposits independently from the rent schedule.
export async function heldDeposit(db, company, contract) {
  const { rows:[row] } = await db.query(`SELECT COALESCE(sum(r.amount - COALESCE((
    SELECT sum(i.amount) FROM rental_outflow_items i
    WHERE i.company_id=r.company_id AND COALESCE(i.receipt_id,i.carry_id)=r.id),0)),0)*100 AS cents
    FROM rental_funds r WHERE r.company_id=$1 AND r.contract_id=$2 AND kind='deposit'`,[company,contract]);
  return Number(row.cents);
}

function normalize(body) {
  const kind = body?.kind ?? 'rent';
  if (!['rent','deposit'].includes(kind)) fail('RENTAL_INVALID');
  if (!body || !['cash','bank'].includes(body.method) ||
      typeof body.request_key !== 'string' || !/^[0-9a-f]{32}$/.test(body.request_key) ||
      !Array.isArray(body.months) || (kind==='deposit' ? body.months.length!==0 : !body.months.length) || body.months.length>120 ||
      !Number.isSafeInteger(body.cents) || body.cents<=0 || body.cents>999999999999) fail('RENTAL_INVALID');
  if (body.prior_open !== undefined && (kind!=='rent' || !Array.isArray(body.prior_open) ||
      body.prior_open.some(m=>typeof m!=='string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m)))) fail('RENTAL_INVALID');
  const months = body.months.map(m => {
    if (typeof m !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || m<'1900-01') fail('RENTAL_PERIOD');
    return m;
  }).sort();
  if (new Set(months).size!==months.length) fail('RENTAL_INVALID');
  return { kind, contract:identifier(body.contract_id), account:identifier(body.account_id),
    method:body.method, key:body.request_key, months };
}

export async function postMovement(db, company, userId, account, date, code, lease, amount, months,
  categoryName='Canoni di locazione', type='income') {
  const category = await db.query(`SELECT id FROM categories WHERE company_id=$1 AND is_active
    AND direction=$2 AND name=$3 ORDER BY id LIMIT 1 FOR SHARE`, [company,type,categoryName]);
  const categoryId = category.rows[0]?.id ?? (await db.query(`INSERT INTO categories(company_id,name,direction)
    VALUES ($1,$2,$3) RETURNING id`,[company,categoryName,type])).rows[0].id;
  const description = ['Locazioni',code,lease.tenant,lease.unit,months.join(', ')].filter(Boolean).join(' · ');
  const { rows:[movement] } = await db.query(`INSERT INTO transactions
    (company_id,date,type,amount_total,description,property_id,category_id,rental_code,contact_id)
    VALUES ($1,$2,$8,$3,$4,$5,$6,$7,$9) RETURNING id`,
  [company,date,amount,description,lease.property_id,categoryId,code,type,lease.contact_id ?? null]);
  await db.query(`INSERT INTO transaction_accounts(transaction_id,account_id,direction,amount)
    VALUES ($1,$2,$4,$3)`,[movement.id,account,amount,type==='income'?'in':'out']);
  await db.query('UPDATE accounts SET balance=balance+$3 WHERE company_id=$1 AND id=$2',[company,account,type==='income'?amount:'-'+amount]);
  await writeAuditLog({client:db,companyId:company,userId,entityType:'movements',entityId:movement.id,
    action:'create',meta:{type,rental_code:code}});
  return movement.id;
}

// Caller holds the exclusive company lock until the movement, receipt and audit commit together.
export async function collect(db, company, user, body) {
  const {contract,account,method,key,months,kind} = normalize(body);
  const acknowledged=body.prior_open ?? [];
  const actor = (await operators(db,company,user)).operators.find(o => o.id===Number(user.user_id));
  if (!actor?.enabled) fail('RENTAL_NO_COLLECTION',403);
  const {rows:[existing]} = await db.query(`SELECT id,kind,operator_id,contract_id,account_id,method,
    amount*100 AS cents,snapshot FROM rental_receipts WHERE company_id=$1 AND request_key=$2`,[company,key]);
  if (existing) {
    if (existing.kind!==kind || existing.operator_id!==actor.id || existing.contract_id!==contract || existing.account_id!==account ||
        existing.method!==method || Number(existing.cents)!==body.cents ||
        (existing.snapshot.skipped || []).map(l=>l.month).join()!==acknowledged.join() ||
        existing.snapshot.lines.map(l=>l.month).join()!==months.join()) fail('RENTAL_STALE',409);
    return { id:existing.id, replay:true };
  }
  const {rows:[lease]} = await db.query(`SELECT r.revision,r.property_id,a.contact_id,(c.deposit*100)::bigint AS deposit_limit,p.name AS unit,p.external_id,
    ru.kind AS unit_kind,
    concat_ws(' · ',ru.complex,ru.building,ru.lane,ru.unit_number,p.address) AS location,
    COALESCE(a.business_name,concat_ws(' ',a.last_name,a.first_name)) AS tenant,
    (SELECT string_agg(COALESCE(w.business_name,concat_ws(' ',w.last_name,w.first_name)),', ' ORDER BY w.id)
      FROM rental_parties w WHERE w.company_id=r.company_id AND w.id IN (
        SELECT (s->>'party_id')::int FROM unnest($3::date[]) AS m(value)
        CROSS JOIN LATERAL (SELECT h.shares FROM rental_ownership h
          WHERE h.company_id=r.company_id AND h.property_id=r.property_id
            AND h.valid_from<=COALESCE(m.value,(CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Rome')::date)
          ORDER BY h.valid_from DESC LIMIT 1) active
        CROSS JOIN LATERAL jsonb_array_elements(active.shares) AS s
      )) AS owners,
    co.name AS company,(CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Rome')::date::text AS today
    FROM rental_terms r JOIN contracts c ON c.company_id=r.company_id AND c.id=r.contract_id
    JOIN rental_parties a ON a.company_id=r.company_id AND a.id=r.tenant_id
    JOIN properties p ON p.company_id=r.company_id AND p.id=r.property_id
    JOIN rental_units ru ON ru.company_id=r.company_id AND ru.property_id=r.property_id
    JOIN companies co ON co.id=r.company_id
    WHERE r.company_id=$1 AND r.contract_id=$2 FOR UPDATE OF r FOR SHARE OF a`,[company,contract,months.length ? months.map(m=>m+'-01') : [null]]);
  if (!lease) fail('NOT_FOUND',404);
  if (lease.revision!==body.revision) fail('RENTAL_STALE',409);
  // Evaluate the selection and earlier dues against the same locked schedule.
  const {rows:schedule} = await db.query(`SELECT to_char(m.month,'YYYY-MM') AS month,
      (${priceAt} * 100)::bigint::text AS cents,paid.month AS covered,
      v.status,v.cutoff > m.month AS historical,v.entries->to_char(m.month,'YYYY-MM')->>'state' AS mark
    FROM rental_terms r
    JOIN contracts c ON c.company_id=r.company_id AND c.id=r.contract_id
    CROSS JOIN LATERAL (
      SELECT unnest($3::date[]) AS month
      UNION
      SELECT d::date FROM generate_series(r.first_due::timestamp,
        LEAST($4::date, $5::date - 1, c.end_date)::timestamp, interval '1 month') d
      WHERE $5::date IS NOT NULL
    ) AS m
    LEFT JOIN LATERAL (SELECT status,cutoff,entries FROM rental_openings
      WHERE company_id=r.company_id AND contract_id=r.contract_id ORDER BY version DESC LIMIT 1) v ON true
    LEFT JOIN rental_paid_months paid ON paid.company_id=r.company_id AND paid.contract_id=r.contract_id AND paid.month=m.month
    WHERE r.company_id=$1 AND r.contract_id=$2 AND m.month>=r.first_due AND (c.end_date IS NULL OR m.month<=c.end_date) ORDER BY m.month`,
  [company,contract,months.map(m=>m+'-01'),lease.today,months.length ? months.at(-1)+'-01' : null]);
  const selected=new Set(months);
  const lines=schedule.filter(l=>selected.has(l.month));
  if (lines.length!==months.length) fail('RENTAL_PERIOD');
  if (lines.some(l=>l.covered)) fail('RENTAL_ALREADY_PAID',409);
  const blocked=l=>l.status==='draft' ? l.historical || l.mark :
    l.status==='confirmed' && l.historical && l.mark!=='due';
  if (lines.some(blocked)) fail('RENTAL_OPENING_BLOCKED',409);
  const items = lines.map(l=>({ month:l.month,cents:Number(l.cents) }));
  if (kind==='deposit') {
    if (await heldDeposit(db,company,contract) + body.cents > Number(lease.deposit_limit)) fail('RENTAL_DEPOSIT_LIMIT',409);
  } else if (items.some(l=>!l.cents) || items.reduce((sum,l)=>sum+l.cents,0)!==body.cents) fail('RENTAL_STALE',409);
  const skipped=schedule.filter(l=>!selected.has(l.month) && !l.covered && !blocked(l) && Number(l.cents)>0)
    .map(l=>({month:l.month,cents:Number(l.cents)}));
  if (skipped.length!==acknowledged.length || skipped.some((l,i)=>l.month!==acknowledged[i]))
    fail('RENTAL_PRIOR_OPEN',409);
  const decision=skipped.length ? {skipped, acknowledged_at:new Date().toISOString()} : {};
  delete lease.deposit_limit;
  const {rows:[target]} = await db.query(`SELECT name FROM accounts WHERE company_id=$1 AND id=$2
    AND type=$3 AND is_active FOR UPDATE`,[company,account,method]);
  if (!target) fail('RENTAL_ACCOUNT',409);
  const year = Number(lease.today.slice(0,4));
  const code = await newCode(db,year);
  const amount = (body.cents / 100).toFixed(2);
  const movement = await postMovement(db,company,actor.id,account,lease.today,code,lease,amount,
    kind==='deposit'?['Cauzione']:months,kind==='deposit'?'Cauzioni ricevute':'Canoni di locazione');
  const counter = await db.query(`INSERT INTO rental_counters(company_id,year,last_number) VALUES ($1,$2,1)
    ON CONFLICT(company_id,year) DO UPDATE SET last_number=rental_counters.last_number+1 RETURNING last_number`,
  [company,year]);
  const snapshot = { ...lease, lines:items, account:target.name, ...decision };
  const {rows:[receipt]} = await db.query(`INSERT INTO rental_receipts
    (company_id,contract_id,operator_id,operator_name,issued_on,issue_year,internal_number,code,
     request_key,method,account_id,movement_id,amount,snapshot,kind)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
  [company,contract,actor.id,actor.name,lease.today,year,counter.rows[0].last_number,code,key,method,account,movement,amount,snapshot,kind]);
  await db.query(`INSERT INTO rental_paid_months(company_id,contract_id,receipt_id,month,amount)
    SELECT $1,$2,$3,(x.month || '-01')::date,x.cents/100.0 FROM jsonb_to_recordset($4::jsonb) x(month text,cents bigint)`,
  [company,contract,receipt.id,JSON.stringify(items)]);
  await writeAuditLog({client:db,companyId:company,userId:actor.id,entityType:'rental_receipt',entityId:receipt.id,
    action:'rental.collect',meta:{code,contract,months,amount,method,movement,kind,...decision}});
  return receipt;
}
