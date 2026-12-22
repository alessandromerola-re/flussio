import { canAdjust } from './rentalContracts.js';
import { fail, identifier } from './rentalRegistry.js';
import { priceAt } from './rentalReceipts.js';
import { writeAuditLog } from './audit.js';

const isMonth = m => typeof m==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) && m>='1900-01';
const object = value => value && typeof value==='object' && !Array.isArray(value);
const same = (a,b) => a?.state===b?.state && a?.source===b?.source && a?.cents===b?.cents;

function normalize(body) {
  if (!object(body) || !['draft','confirm','correct','cancel'].includes(body.action) ||
      !isMonth(body.cutoff) || !object(body.entries) || !object(body.receipts) ||
      !Number.isInteger(body.version) || body.version<0 || !Number.isInteger(body.revision) ||
      typeof body.request_key!=='string' || !/^[0-9a-f]{32}$/.test(body.request_key)) fail('RENTAL_INVALID');
  const entries = {};
  for (const [month,entry] of Object.entries(body.entries)) {
    if (!isMonth(month) || !object(entry) || !['paid','due','review'].includes(entry.state) ||
        (month>=body.cutoff && entry.state!=='paid') || !Number.isSafeInteger(entry.cents) || entry.cents<=0)
      fail('RENTAL_INVALID');
    if (typeof entry.source!=='string' || !entry.source.trim() || entry.source.length>240 ||
        /[\x00-\x1f]/.test(entry.source)) fail('RENTAL_OPENING_SOURCE');
    entries[month] = {state:entry.state,cents:entry.cents,source:entry.source.trim()};
  }
  const reason = body.reason ?? '';
  if (typeof reason!=='string' || reason.length>300 || /[\x00-\x1f]/.test(reason) ||
      (['correct','cancel'].includes(body.action) && !reason.trim())) fail('RENTAL_REASON');
  return { entries, reason:reason.trim() || null };
}

// Called under the same company lock as receipts, reversals and payouts.
// The latest version alone is effective. Corrections append a version and keep the original evidence.
export async function saveOpening(db,company,id,body,user) {
  const {entries,reason} = normalize(body);
  const {action,cutoff,request_key:key} = body;
  if (identifier(body.company_id)!==company) fail('RENTAL_STALE',409);
  if (action!=='draft' && !await canAdjust(db,user)) fail('RENTAL_RESTRICTED',403);
  const request = JSON.stringify({action,cutoff,entries,reason,revision:body.revision,
    version:body.version,receipts:body.receipts});
  const {rows:[prior]} = await db.query(`SELECT contract_id,actor_id,version,request=$3::jsonb AS matches
    FROM rental_openings WHERE company_id=$1 AND request_key=$2`,[company,key,request]);
  if (prior) {
    if (prior.contract_id!==id || prior.actor_id!==Number(user.user_id) || !prior.matches) fail('RENTAL_STALE',409);
    return {opening_version:prior.version,replay:true};
  }
  const {rows:[lease]} = await db.query(`SELECT r.revision,to_char(r.first_due,'YYYY-MM') AS first,
      to_char(c.end_date,'YYYY-MM') AS last
    FROM rental_terms r JOIN contracts c ON c.company_id=r.company_id AND c.id=r.contract_id
    WHERE r.company_id=$1 AND r.contract_id=$2 FOR UPDATE OF r,c`,[company,id]);
  if (!lease) fail('NOT_FOUND',404);
  const {rows:[old]} = await db.query(`SELECT version,contract_revision,status,to_char(cutoff,'YYYY-MM') AS cutoff,entries
    FROM rental_openings WHERE company_id=$1 AND contract_id=$2 ORDER BY version DESC LIMIT 1`,[company,id]);
  if ((old?.version || 0)!==body.version || lease.revision!==body.revision ||
      (action==='correct')!==(old?.status==='confirmed') ||
      (['confirm','cancel'].includes(action) && old?.status!=='draft') ||
      (old && old.status!=='cancelled' && old.cutoff!==cutoff)) fail('RENTAL_STALE',409);

  const changed = [...new Set([...Object.keys(old?.entries || {}),...Object.keys(entries)])]
    .filter(m=>!same(old?.entries[m],entries[m])).sort();
  if (action==='confirm' && (old.contract_revision!==lease.revision || old.cutoff!==cutoff || changed.length))
    fail('RENTAL_STALE',409);
  if (action==='correct' && !changed.length) fail('RENTAL_INVALID');
  if (action==='correct') {
    const linked=await db.query(`SELECT 1 FROM rental_carryovers WHERE company_id=$1 AND contract_id=$2
      AND status='confirmed' AND period=ANY($3::text[])`,[company,id,changed]);
    if (linked.rowCount) fail('RENTAL_CARRY_LOCK',409);
  }
  if (action==='cancel') {
    if (Object.keys(entries).length || cutoff!==old.cutoff) fail('RENTAL_INVALID');
  } else {
    await checkSchedule(db,company,id,lease,cutoff,entries,body.receipts,action,old);
  }
  const version = body.version+1;
  const status = action==='cancel' ? 'cancelled' : action==='draft' ? 'draft' : 'confirmed';
  await db.query(`INSERT INTO rental_openings
    (company_id,contract_id,version,contract_revision,status,cutoff,entries,actor_id,reason,request_key,request)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
  [company,id,version,lease.revision,status,cutoff+'-01',JSON.stringify(entries),user.user_id,reason,key,request]);
  if (status==='confirmed') {
    await db.query(`DELETE FROM rental_paid_months
      WHERE company_id=$1 AND contract_id=$2 AND opening_version IS NOT NULL`,[company,id]);
    await db.query(`INSERT INTO rental_paid_months(company_id,contract_id,month,amount,opening_version)
      SELECT company_id,contract_id,(e.key || '-01')::date,(e.value->>'cents')::bigint / 100.0,version
      FROM rental_openings CROSS JOIN LATERAL jsonb_each(entries) e
      WHERE company_id=$1 AND contract_id=$2 AND version=$3 AND e.value->>'state'='paid'`,[company,id,version]);
  }
  await writeAuditLog({client:db,companyId:company,userId:user.user_id,entityType:'rental_opening',
    entityId:id,action:'rental.opening.'+action,meta:{version,cutoff,reason,previous_version:body.version,
      changes:changed.map(month=>({month,before:old?.entries[month] ?? null,after:entries[month] ?? null}))}});
  return {opening_version:version,replay:false};
}

async function checkSchedule(db,company,id,lease,cutoff,entries,receipts,action,old) {
  const months = Object.keys(entries);
  if (months.some(m=>m<lease.first || (lease.last && m>lease.last))) fail('RENTAL_PERIOD');
  // Include all historical months, plus only explicitly documented prepayments after cutover.
  const {rows} = await db.query(`WITH months AS (
      SELECT generate_series($3::date::timestamp,
        LEAST($4::date - interval '1 month',$5::date::timestamp),interval '1 month')::date AS month
      UNION SELECT unnest($6::date[])
    )
    SELECT to_char(m.month,'YYYY-MM') AS month,(${priceAt}*100)::bigint AS cents,p.receipt_id
    FROM months m JOIN contracts c ON c.company_id=$1 AND c.id=$2
    LEFT JOIN rental_paid_months p ON p.company_id=c.company_id AND p.contract_id=c.id AND p.month=m.month`,
  [company,id,lease.first+'-01',cutoff+'-01',lease.last ? lease.last+'-01' : null,
    months.filter(m=>m>=cutoff).map(m=>m+'-01')]);
  for (const row of rows) {
    const {month,receipt_id:receipt} = row;
    const entry = entries[month];
    if ((receipts[month] ?? null)!==receipt) fail('RENTAL_STALE',409);
    if (receipt) {
      // A later Flussio receipt overrides a verified debt. Keep it due underneath for reversals.
      if (!same(old?.entries[month],entry) || (entry && entry.state!=='due')) fail('RENTAL_ALREADY_PAID',409);
      continue;
    }
    const cents = Number(row.cents);
    if (entry && entry.cents!==cents) fail('RENTAL_STALE',409);
    if (action!=='draft' && cents>0 && !entry) fail('RENTAL_OPENING_INCOMPLETE',409);
  }
  if (action==='confirm' && !rows.some(r=>Number(r.cents)>0)) fail('RENTAL_PERIOD');
}
