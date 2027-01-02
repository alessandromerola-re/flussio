import { directoryChoices,linkParty } from '../services/rentalDirectory.js';
import express from 'express';
import { query } from '../db/index.js';
import { moduleWriteRoute, requireModuleRead, sendModuleError } from '../modules/access.js';
import { writeAuditLog } from '../services/audit.js';
import { fail, identifier, newProperty, normalizeParty, normalizeUnit } from '../services/rentalRegistry.js';

import { financialView, disburse } from '../services/rentalSettlements.js';
import { saveOwnership } from '../services/rentalOwnership.js';
import { handover } from '../services/rentalHandovers.js';
import { collect, operators, operatorNameSql, saveOperator } from '../services/rentalReceipts.js';
import { carryMovements, saveCarry } from '../services/rentalCarryovers.js';
import { saveOpening } from '../services/rentalOpenings.js';
import { adjustmentUserId, canAdjust, saveContract } from '../services/rentalContracts.js';
import { sendError } from '../utils/httpErrors.js';

const router = express.Router();
const capabilities = ['properties'];
const isAdmin = req => ['admin','super_admin'].includes(req.companyRole);
const rentalsOnly = req => req.accessScope === 'real_estate';

// No finance directory, reconciliation, or matching of existing movements.
router.use(['/directory','/carryovers'], (req,res,next) => rentalsOnly(req)
  ? sendError(res,403,'RENTAL_RESTRICTED','Rental access only.') : next());

async function grants(db,req) {
  const permissions = await operators(db,req.companyId,req.user);
  const holder = rentalsOnly(req) && permissions.can_view_statements
    ? await adjustmentUserId(db) : null;
  return { permissions:{...permissions,can_view_statements:holder!=null}, holder };
}

function rentalProjection(state) {
  state.rentals_only=true;
  state.available=[];
  state.carryovers=[];
  if (!state.can_collect) state.payment_accounts=[];
  for (const party of state.parties) delete party.contact_id;
  for (const receipt of state.receipts) {
    delete receipt.movement_id;
    delete receipt.snapshot.contact_id;
    delete receipt.snapshot.distribution;
    delete receipt.snapshot.expense_note;
    delete receipt.snapshot.paper;
    if (!state.can_view_statements && (receipt.method!=='cash' || receipt.holder_id!==state.operator_id)) {
      delete receipt.expenses;
      delete receipt.settled;
      if (receipt.kind!=='deposit') delete receipt.balance_cents;
    }
  }
  // A former manager's payout history is not part of personal expense history.
  state.outflows=state.outflows.filter(f=>f.kind==='expense');
  for (const outflow of state.outflows) delete outflow.movement_id;
  // Keep the unit's title history for accurate month/owner filtering of rent.
  // The actual settlements, distribution amounts and expenses remain private.
  if (!state.can_view_statements) delete state.owner_due;
}

// A single consistent snapshot for the company. Never infer ownership from
// properties.contact_id, which may instead identify a tenant or caretaker.
async function registry(db, req, internal=false) {
  const {companyId:company,user}=req;
  const admin=isAdmin(req);
  const canAdjustMonth = await canAdjust(db, user);
  const review = !internal && canAdjustMonth && !!user.is_super_admin;
  const result = await db.query(`
    SELECT
      $1::int AS company_id,
      (SELECT name FROM companies WHERE id=$1) AS company_name,
      (CURRENT_TIMESTAMP AT TIME ZONE 'Europe/Rome')::date::text AS today,
      -- Independent, company-scoped ledger evidence for the manager. Do not
      -- expose unrelated transactions or full balances of mixed-use accounts.
      CASE WHEN $4::boolean THEN COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id',t.id,'code',t.rental_code,'type',t.type,'cents',(t.amount_total*100)::bigint,
        'entries',COALESCE((SELECT jsonb_agg(jsonb_build_object(
          'account_id',a.id,'method',a.type,'direction',ta.direction,'cents',(ta.amount*100)::bigint))
          FROM transaction_accounts ta JOIN accounts a ON a.id=ta.account_id AND a.company_id=$1
          WHERE ta.transaction_id=t.id),'[]'::jsonb)) ORDER BY t.id DESC)
        FROM transactions t WHERE t.company_id=$1 AND t.rental_code IS NOT NULL),'[]'::jsonb)
      END AS rental_postings,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'sender_id',sender_id,'status',status,
        'receipt_ids',receipt_ids,'net_lines',net_lines,'prepared_at',prepared_at,'resolved_by',resolved_by,
        'resolved_name',(SELECT ${operatorNameSql} FROM users u LEFT JOIN rental_operators o
          ON o.user_id=u.id AND o.company_id=$1 WHERE u.id=resolved_by),
        'resolved_at',resolved_at,'cents',(amount*100)::bigint) ORDER BY id DESC)
        FROM rental_handovers WHERE company_id=$1 AND (sender_id=$2 OR $3)),'[]'::jsonb) AS handovers,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'type',type) ORDER BY name,id)
        FROM accounts WHERE company_id=$1 AND is_active AND type IN ('cash','bank')),'[]'::jsonb) AS payment_accounts,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id',id,'contract_id',contract_id,'code',code,'issued_on',issued_on,'kind',kind,'account_id',account_id,
        'holder_id',COALESCE((SELECT h.resolved_by FROM rental_handovers h WHERE h.company_id=r.company_id AND h.id=r.handover_id AND h.status='received'),operator_id),
        'pending',EXISTS(SELECT 1 FROM rental_handovers h WHERE h.company_id=r.company_id AND h.id=r.handover_id AND h.status='pending'),
        'carry',carry,'internal_number',internal_number,'operator_id',operator_id,'operator_name',operator_name,
        'handover_id',handover_id,'method',method,'movement_id',movement_id,'cents',(amount*100)::bigint,'snapshot',snapshot)
        ORDER BY id DESC) FROM rental_funds r WHERE company_id=$1),'[]'::jsonb) AS receipts,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id',b.id,'contract_id',b.contract_id,'period',b.period,'status',b.status,'version',b.version,
        'details',b.details,'snapshot',b.snapshot,'operator_id',b.operator_id,'operator_name',b.operator_name,
        'movement_id',b.movement_id,'method',b.method,'cents',(b.amount*100)::bigint,
        'actor_id',b.actor_id,'actor_name',${operatorNameSql},'updated_at',b.updated_at,
        'history',CASE WHEN $3 THEN (SELECT jsonb_agg(jsonb_build_object(
          'actor',${operatorNameSql},'version',h.meta->'version','at',h.created_at::timestamptz,
          'status',CASE h.action WHEN 'rental.carry.confirm' THEN 'confirmed'
            WHEN 'rental.carry.cancel' THEN 'cancelled' ELSE 'draft' END,
          'reason',h.meta->>'reason','net',h.meta->'net','source',h.meta->'after'->>'source') ORDER BY h.id DESC)
          FROM audit_log h LEFT JOIN users u ON u.id=h.user_id
          LEFT JOIN rental_operators o ON o.company_id=h.company_id AND o.user_id=h.user_id
          WHERE h.company_id=b.company_id AND h.entity_type='rental_carry' AND h.entity_id=b.id::text) END,
        'reason',(SELECT e.request->>'reason' FROM rental_carry_events e
          WHERE e.company_id=b.company_id AND e.carry_id=b.id AND e.version=b.version))
        ORDER BY b.updated_at DESC,b.id DESC)
        FROM rental_carryovers b JOIN users u ON u.id=b.actor_id
        LEFT JOIN rental_operators o ON o.company_id=b.company_id AND o.user_id=b.actor_id
        WHERE b.company_id=$1 AND ($3 OR b.actor_id=$2 OR b.operator_id=$2)),'[]'::jsonb) AS carryovers,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id',f.id,'kind',f.kind,'actor_id',f.actor_id,'actor_name',f.actor_name,'owner_id',f.owner_id,
        'owner_name',f.owner_name,'code',f.code,'issued_on',f.issued_on,'created_at',f.created_at,
        'cents',(f.amount*100)::bigint,'account_id',f.account_id,'movement_id',f.movement_id,'reason',f.reason,
        'items',(SELECT jsonb_agg(jsonb_build_object('receipt_id',COALESCE(i.receipt_id,i.carry_id),'cents',(i.amount*100)::bigint,
          'lines',i.detail) ORDER BY COALESCE(i.receipt_id,i.carry_id)) FROM rental_outflow_items i
          WHERE i.company_id=$1 AND i.outflow_id=f.id)) ORDER BY f.id DESC)
        FROM rental_outflows f WHERE f.company_id=$1),'[]'::jsonb) AS outflows,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id',c.id,'property_id',c.property_id,'tenant',CASE WHEN r.tenant_id IS NULL THEN t.name ELSE
          COALESCE(a.business_name,concat_ws(' ',a.last_name,a.first_name)) END,
        'tenant_id',r.tenant_id,'first_due',r.first_due,'revision',r.revision,
        'opening',(SELECT jsonb_build_object('version',v.version,'status',v.status,
          'cutoff',to_char(v.cutoff,'YYYY-MM'),'entries',v.entries,'contract_revision',v.contract_revision,
          'history',(SELECT jsonb_agg(jsonb_build_object('action',h.action,'operator_name',${operatorNameSql},
            'at',h.created_at::timestamptz,'meta',h.meta) ORDER BY h.id DESC) FROM audit_log h
            LEFT JOIN users u ON u.id=h.user_id
            LEFT JOIN rental_operators o ON o.company_id=h.company_id AND o.user_id=h.user_id
            WHERE h.company_id=v.company_id AND h.entity_type='rental_opening' AND h.entity_id=v.contract_id::text))
          FROM rental_openings v WHERE v.company_id=r.company_id AND v.contract_id=r.contract_id
          ORDER BY v.version DESC LIMIT 1),
        'deposit',c.deposit::text,'plates',r.plates,'keys_given',r.keys_given,'remotes_given',r.remotes_given,
        'prices',COALESCE((SELECT jsonb_agg(jsonb_build_object('month',to_char(f.month,'YYYY-MM'),
          'kind',f.kind,'amount',f.amount::text) ORDER BY f.month,f.kind)
          FROM rental_prices f WHERE f.company_id=r.company_id AND f.contract_id=r.contract_id),'[]'::jsonb),
        'history',COALESCE((SELECT jsonb_agg(jsonb_build_object('action',h.action,'user_id',h.user_id,
          'operator_name',${operatorNameSql},'at',h.created_at::timestamptz,'meta',h.meta) ORDER BY h.id DESC) FROM audit_log h
          LEFT JOIN users u ON u.id=h.user_id
          LEFT JOIN rental_operators o ON o.company_id=h.company_id AND o.user_id=h.user_id
          WHERE h.company_id=r.company_id AND h.entity_type='rental_contract'
          AND h.entity_id=r.contract_id::text),'[]'::jsonb),
        'start_date',c.start_date,'end_date',c.end_date,'monthly_rent',c.monthly_rent::text
      ) ORDER BY c.start_date,c.id)
        FROM contracts c
        JOIN rental_units u ON u.company_id=c.company_id AND u.property_id=c.property_id
        LEFT JOIN rental_terms r ON r.company_id=c.company_id AND r.contract_id=c.id
        LEFT JOIN rental_parties a ON a.company_id=r.company_id AND a.id=r.tenant_id
        LEFT JOIN contacts t ON t.company_id=c.company_id AND t.id=c.tenant_contact_id
        WHERE c.company_id=$1), '[]'::jsonb) AS contracts,
      COALESCE((SELECT jsonb_agg(to_jsonb(a) ORDER BY a.id)
        FROM rental_parties a WHERE a.company_id=$1), '[]'::jsonb) AS parties,
      COALESCE((SELECT jsonb_agg(to_jsonb(u) || jsonb_build_object(
        'name',p.name,'address',p.address,'external_id',p.external_id,'is_active',p.is_active,
        'linked_from',u.linked_from::text,
        'ownership',COALESCE((SELECT jsonb_agg(jsonb_build_object('month',to_char(h.valid_from,'YYYY-MM'),
            'shares',h.shares) ORDER BY h.valid_from DESC) FROM rental_ownership h
          WHERE h.company_id=u.company_id AND h.property_id=u.property_id),'[]'::jsonb),
        'shares', COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'party_id',s.party_id,'share',s.share::text) ORDER BY s.party_id)
          FROM rental_shares s WHERE s.company_id=u.company_id AND s.property_id=u.property_id),'[]'::jsonb)
        ) ORDER BY p.name,p.id)
        FROM rental_units u JOIN properties p ON p.company_id=u.company_id AND p.id=u.property_id
        WHERE u.company_id=$1), '[]'::jsonb) AS units,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
          'address',p.address,'external_id',p.external_id) ORDER BY p.name,p.id)
        FROM properties p WHERE p.company_id=$1 AND p.is_active
          AND NOT EXISTS (SELECT 1 FROM rental_units u WHERE u.company_id=$1 AND u.property_id=p.id)
        ), '[]'::jsonb) AS available
  `, [company,user.user_id,!!user.is_super_admin,review]);
  const {permissions,holder}=await grants(db,req);
  const state=financialView({ ...result.rows[0], ...permissions, can_adjust_month: canAdjustMonth },
    internal ? null : holder);
  if (!review) delete state.rental_postings;
  if (internal) return state;
  state.directory_admin=admin;
  if (rentalsOnly(req)) rentalProjection(state);
  else if (admin || state.can_manage_contracts) state.directory_choices=await directoryChoices(db,company);
  if (!admin) {
    for (const party of state.parties) {
      delete party.tax_id;
      delete party.vat_number;
      delete party.address; // legacy addresses have not been classified
      delete party.fiscal_address;
    }
  }
  state.opening_funds=state.receipts.filter(r=>r.carry);
  state.receipts=state.receipts.filter(r=>!r.carry);
  return state;
}

// Only list metadata. Do not fetch cash, tax data, receipts or the audit trail
// for a finance user opening the shared directory.
router.get('/directory', requireModuleRead(capabilities), async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const { rows } = await query(`SELECT
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id',a.id,'contact_id',a.contact_id,'role',a.role,'kind',a.kind,
        'first_name',a.first_name,'last_name',a.last_name,'business_name',a.business_name))
        FROM rental_parties a WHERE a.company_id=$1),'[]') AS parties,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'property_id',u.property_id,'kind',u.kind,'complex',u.complex,'building',u.building,
        'lane',u.lane,'unit_number',u.unit_number,
        'shares',COALESCE((SELECT jsonb_agg(jsonb_build_object('party_id',s.party_id,'share',s.share)
          ORDER BY s.party_id) FROM rental_shares s WHERE s.company_id=u.company_id
          AND s.property_id=u.property_id),'[]')))
        FROM rental_units u WHERE u.company_id=$1),'[]') AS units,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'id',c.id,'property_id',c.property_id,'tenant_id',r.tenant_id,'plates',r.plates,
        'tenant',CASE WHEN r.tenant_id IS NULL THEN t.name ELSE
          COALESCE(a.business_name,concat_ws(' ',a.last_name,a.first_name)) END,
        'start_date',c.start_date,'end_date',c.end_date) ORDER BY c.start_date,c.id)
        FROM contracts c JOIN rental_units u ON u.company_id=c.company_id AND u.property_id=c.property_id
        LEFT JOIN rental_terms r ON r.company_id=c.company_id AND r.contract_id=c.id
        LEFT JOIN rental_parties a ON a.company_id=r.company_id AND a.id=r.tenant_id
        LEFT JOIN contacts t ON t.company_id=c.company_id AND t.id=c.tenant_contact_id
        WHERE c.company_id=$1),'[]') AS contracts`, [req.companyId]);
    return res.json(rows[0]);
  } catch (error) { return sendModuleError(res, error); }
});

router.get('/permissions', requireModuleRead(capabilities), async (req,res)=>{
  try {
    res.set('Cache-Control','no-store');
    const {permissions:{can_collect,can_manage_contracts,can_edit_contacts,can_view_statements}}=await grants({query},req);
    return res.json({can_collect,can_manage_contracts,can_edit_contacts,directory_admin:isAdmin(req),
      ...(rentalsOnly(req) ? {rentals_only:true,can_view_statements} : {})});
  } catch (error) { return sendModuleError(res,error); }
});

router.get('/', requireModuleRead(capabilities), async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    return res.json(await registry({ query },req));
  } catch (error) { return sendModuleError(res, error); }
});

router.get('/carryovers/movements', requireModuleRead(['properties','property_links','finance']), async (req,res)=>{
  try {
    res.set('Cache-Control','no-store');
    const db={query};
    if (!(await operators(db,req.companyId,req.user)).can_collect) fail('RENTAL_RESTRICTED',403);
    return res.json(await carryMovements(db,req.companyId,req.query));
  } catch (error) { return sendModuleError(res,error); }
});

const conflicts = {
  rental_contact_once: 'RENTAL_STALE',
  rental_units_pkey: 'RENTAL_LINKED',
  rental_units_company_id_property_id_key: 'RENTAL_LINKED',
  rental_cadastral_key: 'RENTAL_DUPLICATE_UNIT',
  rental_party_tax_key: 'RENTAL_DUPLICATE_PARTY',
  rental_party_vat_key: 'RENTAL_DUPLICATE_PARTY',
};

function save(work) {
  return moduleWriteRoute(work===saveParty ? [...capabilities,'finance'] : capabilities, async (req, db) => {
    try {
      const company = req.companyId;
      if (rentalsOnly(req) && work===saveParty && req.body?.directory!=null) fail('RENTAL_RESTRICTED',403);
      const id = req.params.id === undefined ? null : identifier(req.params.id);
      const event = await work(db, company, id, req.body, req.user, isAdmin(req));
      await writeAuditLog({
        client: db, companyId: company, userId: req.user.user_id,
        action: id ? 'rental.update' : 'rental.create', ...event,
      });
      return { status: id ? 200 : 201, body: { saved_id: event.entityId, ...await registry(db,req) } };
    } catch (error) {
      if (error.code === '23505' && conflicts[error.constraint]) fail(conflicts[error.constraint], 409);
      throw error;
    }
  });
}

// Identifiers come only from the fixed lists returned by the normalizers above.
// All values are bound parameters. Require the exact version the editor opened.
async function persist(db, company, id, revision, table, key, fields) {
  const columns = Object.keys(fields);
  if (!id) {
    const params = columns.map((_, i) => '$' + (i + 2));
    const { rows } = await db.query(
      `INSERT INTO ${table}(company_id,${columns.join(',')}) VALUES ($1,${params.join(',')}) RETURNING ${key}`,
      [company, ...Object.values(fields)]);
    return { entityId: rows[0][key], meta: { revision: 1 } };
  }
  const { rows: [old] } = await db.query(
    `SELECT * FROM ${table} WHERE company_id=$1 AND ${key}=$2 FOR UPDATE`, [company, id]);
  if (!old) fail('NOT_FOUND', 404);
  if (old.revision !== revision) fail('RENTAL_STALE', 409);
  const changes = columns.map((field, i) => field + '=$' + (i + 3));
  await db.query(`UPDATE ${table} SET ${changes.join(',')},revision=revision+1 WHERE company_id=$1 AND ${key}=$2`,
    [company, id, ...Object.values(fields)]);
  const changed = columns.filter(field => old[field] !== fields[field]);
  return { entityId: id, meta: { revision: revision + 1, changed } };
}

async function saveParty(db, company, id, body, user, admin) {
  const grant = !admin && await operators(db,company,user);
  let before;
  if (id) {
    before=(await db.query('SELECT * FROM rental_parties WHERE company_id=$1 AND id=$2 FOR UPDATE',[company,id])).rows[0];
    if (!before) fail('NOT_FOUND',404);
  }
  // A delegated contract editor may reuse an owner as a tenant, without
  // changing identity, taxation or a single ownership share.
  if (before && body?.add_tenant===true) {
    if ((!admin && !grant.can_manage_contracts) || before.role!=='owner' ||
        Object.keys(body).some(k=>!['revision','add_tenant'].includes(k))) fail('RENTAL_RESTRICTED',403);
    const update=await persist(db,company,id,body.revision,'rental_parties','id',{role:'both'});
    return {entityType:'rental_party',action:'rental.add_tenant',...update};
  }
  if (!admin) {
    const allowed = id ? ['revision','phone','email','delivery_address']
      : ['kind','role','first_name','last_name','business_name','email','phone','delivery_address','directory'];
    if (!body || Object.keys(body).some(k=>!allowed.includes(k)) ||
        (id ? !grant.can_edit_contacts : !grant.can_manage_contracts || body.role!=='tenant')) {
      fail('RENTAL_RESTRICTED',403);
    }
  }
  const party = normalizeParty({...before,...body});
  const link=await linkParty(db,company,before,party,body.directory,admin);
  const result = await persist(db, company, id, body.revision, 'rental_parties', 'id',
    {...party,contact_id:link.id});
  result.meta.directory={...link,previous_id:before?.contact_id ?? null};
  if (before) {
    result.meta.recapiti = Object.fromEntries(['phone','email','delivery_address']
      .filter(k=>before[k]!==party[k]).map(k=>[k,{before:before[k],after:party[k]}]));
  }
  // Serialize with the owner eligibility check performed by saveUnit.
  if (id && party.role === 'tenant') {
    const shares = await db.query(`SELECT 1 FROM rental_ownership h
      WHERE h.company_id=$1 AND h.shares @> jsonb_build_array(jsonb_build_object('party_id',$2::int))
      LIMIT 1`,[company,id]);
    if (shares.rowCount) fail('RENTAL_OWNER_IN_USE', 409);
  }
  if (id && party.role === 'owner') {
    const links = await db.query('SELECT 1 FROM rental_terms WHERE company_id=$1 AND tenant_id=$2 LIMIT 1', [company,id]);
    if (links.rowCount) fail('RENTAL_TENANT_IN_USE', 409);
  }
  return { entityType: 'rental_party', ...result };
}

async function saveUnit(db, company, id, body, user, admin) {
  if (!admin) fail('RENTAL_RESTRICTED',403);
  const { unit, shares } = normalizeUnit(body);
  // Serialize hierarchy changes before checking both directions of the relationship.
  await db.query('SELECT pg_advisory_xact_lock(7251,$1)',[company]);
  if (unit.parent_property_id) {
    const date=new Date(unit.linked_from+'T00:00:00Z');
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==unit.linked_from) fail('RENTAL_PERIOD');
    const { rows }=await db.query(`WITH RECURSIVE ancestors AS (
      SELECT property_id,parent_property_id FROM rental_units WHERE company_id=$1 AND property_id=$2
      UNION SELECT u.property_id,u.parent_property_id FROM rental_units u
      JOIN ancestors p ON p.parent_property_id=u.property_id WHERE u.company_id=$1
    ) SELECT property_id FROM ancestors`,[company,unit.parent_property_id]);
    if (!rows.length || rows.some(r=>r.property_id===id)) fail('RENTAL_PARENT');
  }
  let property = id;
  if (!id && body.property_id != null) {
    property = identifier(body.property_id);
    const match = await db.query('SELECT id FROM properties WHERE company_id=$1 AND id=$2 AND is_active FOR SHARE',
      [company, property]);
    if (!match.rowCount) fail('NOT_FOUND', 404);
  } else if (!id) {
    const { name, address } = newProperty(body);
    const result = await db.query('INSERT INTO properties(company_id,name,address) VALUES ($1,$2,$3) RETURNING id',
      [company, name, address]);
    property = result.rows[0].id;
  }
  // Updating the shared property requires an explicit edit and the old values.
  // Never rename an existing Flussio property simply because it was linked.
  const changed = [];
  if (id && body.property_edit != null) {
    const { name, address } = newProperty(body.property_edit);
    const previous = body.property_edit.previous;
    if (typeof previous?.name !== 'string' ||
      !(previous.address === null || typeof previous.address === 'string')) fail('RENTAL_INVALID');
    const updated = await db.query(`UPDATE properties SET name=$3,address=$4
      WHERE company_id=$1 AND id=$2 AND name=$5 AND address IS NOT DISTINCT FROM $6`,
    [company, id, name, address, previous.name, previous.address]);
    if (!updated.rowCount) fail('RENTAL_STALE', 409);
    if (previous.name !== name) changed.push('name');
    if (previous.address !== address) changed.push('address');
  }
  const result = await persist(db, company, id, body.revision, 'rental_units', 'property_id',
    id ? unit : { property_id: property, ...unit });
  if (shares.length) {
    const owners = await db.query(`SELECT id FROM rental_parties
      WHERE company_id=$1 AND id=ANY($2::int[]) AND role IN ('owner','both') ORDER BY id FOR SHARE`,
    [company, shares.map(s => s.party_id)]);
    if (owners.rowCount !== shares.length) fail('RENTAL_OWNER');
  }
  const before = await db.query('DELETE FROM rental_shares WHERE company_id=$1 AND property_id=$2 RETURNING party_id,share',
    [company, property]);
  if (shares.length) {
    await db.query(`INSERT INTO rental_shares(company_id,property_id,party_id,share)
      SELECT $1,$2,s.party_id,s.share FROM jsonb_to_recordset($3::jsonb) AS s(party_id int, share numeric)`,
    [company, property, JSON.stringify(shares)]);
  }
  if (changed.length) result.meta.changed.push(...changed);
  result.meta.parent = {property_id:unit.parent_property_id,from:unit.linked_from};
  result.meta.shares = { before: before.rows, after: shares };
  result.meta.shares.from = await saveOwnership(db,company,property,before.rows,shares,body.shares_from);
  return { entityType: 'rental_unit', ...result };
}

router.post('/parties', save(saveParty));
router.put('/parties/:id', save(saveParty));
router.post('/units', save(saveUnit));
router.put('/units/:id', save(saveUnit));
router.post('/contracts', save(async (db,company,id,body,user)=>{
  const event=await saveContract(db,company,id,body,user);
  // A lease brought over from paper can start on hold in this same transaction.
  if (body.opening) {
    await saveOpening(db,company,event.entityId,{
      action:'draft',company_id:body.opening.company_id,request_key:body.opening.request_key,
      cutoff:body.opening.cutoff,entries:{},receipts:{},version:0,revision:1,
    },user);
  }
  return event;
}));
router.put('/contracts/:id', save(saveContract));
router.put('/operators/:id', save(saveOperator));
router.post('/contracts/:id/opening', moduleWriteRoute(capabilities, async (req, db) => {
  if (rentalsOnly(req) && !(await operators(db,req.companyId,req.user)).can_manage_contracts) fail('RENTAL_RESTRICTED',403);
  const result = await saveOpening(db,req.companyId,identifier(req.params.id),req.body,req.user);
  return {body:{...result,...await registry(db,req)}};
},'write',true));
router.post('/receipts', moduleWriteRoute(['properties','property_links','finance'], async (req, db) => {
  const receipt = await collect(db,req.companyId,req.user,req.body);
  return { status:receipt.replay ? 200 : 201, body:{ receipt_id:receipt.id, ...await registry(db,req) } };
}, 'write', true));
router.post('/carryovers', moduleWriteRoute(['properties','property_links','finance'], async (req,db) => {
  const snapshot=await registry(db,req,true);
  const saved=await saveCarry(db,req.companyId,req.user,req.body,snapshot);
  return {body:{...saved,...await registry(db,req)}};
},'write',true));
router.post('/outflows', moduleWriteRoute(['properties','property_links','finance'], async (req, db) => {
  if (rentalsOnly(req) && req.body?.kind!=='expense') fail('RENTAL_RESTRICTED',403);
  const snapshot = await registry(db,req,true);
  const op = await disburse(db,req.companyId,req.body,snapshot);
  return { status:op.replay ? 200 : 201, body:{ outflow_id:op.id, ...await registry(db,req) } };
},'write',true));
const changeCustody = moduleWriteRoute(['properties','finance'], async (req,db) => {
  const id = req.params.id === undefined ? null : identifier(req.params.id);
  await handover(db,req.companyId,req.user,id,req.body);
  return {status:id ? 200 : 201,body:await registry(db,req)};
},'write',true);
router.post('/handovers',changeCustody);
router.put('/handovers/:id',changeCustody);
export default router;
