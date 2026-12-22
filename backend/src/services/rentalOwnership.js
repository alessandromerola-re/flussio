import { fail } from './rentalRegistry.js';

const key = list => list.map(s=>s.party_id+':'+Number(String(s.share).replace(',','.'))).sort().join('|');

// A correction can fill a historical gap. Never rewrite a period already paid out.
export async function saveOwnership(db,company,property,before,after,from) {
  if (key(before)===key(after) && !from) return null;
  const {rows:[current]} = await db.query(`SELECT to_char(valid_from,'YYYY-MM') AS month
    FROM rental_ownership WHERE company_id=$1 AND property_id=$2 ORDER BY valid_from DESC LIMIT 1`,
  [company,property]);
  const month = from || current?.month || '1900-01';
  if (typeof month!=='string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      month<'1900-01') fail('RENTAL_OWNERSHIP_DATE');
  const {rows:[status]} = await db.query(`SELECT count(*)::int AS receipts,
      max(to_char(m.month,'YYYY-MM')) FILTER (WHERE EXISTS (
        SELECT 1 FROM rental_outflow_items i JOIN rental_outflows o
          ON o.company_id=i.company_id AND o.id=i.outflow_id
        WHERE i.company_id=m.company_id AND i.receipt_id=m.receipt_id AND o.kind='payout')) AS paid
    FROM rental_paid_months m JOIN contracts c ON c.company_id=m.company_id AND c.id=m.contract_id
    WHERE m.company_id=$1 AND c.property_id=$2 AND m.month>= $3::date
      AND m.month < COALESCE((SELECT min(valid_from) FROM rental_ownership
        WHERE company_id=$1 AND property_id=$2 AND valid_from>$3::date),'infinity'::date)`,
  [company,property,month+'-01']);
  if (!from && current && status.receipts) fail('RENTAL_OWNERSHIP_DATE',409);
  if (status.paid && month<=status.paid) fail('RENTAL_OWNERSHIP_LOCK',409);
  const fixed=await db.query(`SELECT 1 FROM rental_carryovers b JOIN contracts c
    ON c.company_id=b.company_id AND c.id=b.contract_id
    WHERE b.company_id=$1 AND c.property_id=$2 AND b.status='confirmed' AND b.period<>'deposit'
      AND b.period>=$3 AND b.period<COALESCE((SELECT min(to_char(valid_from,'YYYY-MM')) FROM rental_ownership
        WHERE company_id=$1 AND property_id=$2 AND valid_from>($3||'-01')::date),'infinity')`,
  [company,property,month]);
  if (fixed.rowCount) fail('RENTAL_OWNERSHIP_LOCK',409);
  const shares = after.map(s=>({party_id:s.party_id,share:Number(String(s.share).replace(',','.')).toFixed(4)}))
    .sort((a,b)=>a.party_id-b.party_id);
  await db.query(`INSERT INTO rental_ownership(company_id,property_id,valid_from,shares)
    VALUES ($1,$2,$3,$4) ON CONFLICT(company_id,property_id,valid_from)
    DO UPDATE SET shares=EXCLUDED.shares`,[company,property,month+'-01',JSON.stringify(shares)]);
  // Keep the legacy list as a projection of the most recent version.
  if (current && month<current.month) {
    await db.query('DELETE FROM rental_shares WHERE company_id=$1 AND property_id=$2',[company,property]);
    await db.query(`INSERT INTO rental_shares(company_id,property_id,party_id,share)
      SELECT $1,$2,s.party_id,s.share FROM jsonb_to_recordset($3::jsonb) AS s(party_id int, share numeric)`,
    [company,property,JSON.stringify(before)]);
  }
  return month;
}
