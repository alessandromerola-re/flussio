import { fail, identifier } from './rentalRegistry.js';
import { canAdjust } from './rentalContracts.js';
import { operators } from './rentalReceipts.js';
import { writeAuditLog } from './audit.js';

// All operations take the same exclusive company lock as posting. Ownership changes
// only after the designated recipient independently confirms the counted amount.
export async function handover(db, company, user, id, body) {
  const who = Number(user.user_id);
  const manager = await canAdjust(db,user);
  let action;
  if (!id) {
    if (manager || !(await operators(db,company,user)).can_collect) fail('RENTAL_RESTRICTED',403);
    if (!Array.isArray(body?.receipt_ids) || !body.receipt_ids.length) fail('RENTAL_INVALID');
    const ids = body.receipt_ids.map(identifier);
    const { rows } = await db.query(`SELECT r.id,((r.amount - COALESCE((
        SELECT sum(i.amount) FROM rental_outflow_items i WHERE i.company_id=$1 AND COALESCE(i.receipt_id,i.carry_id)=r.id
      ),0))*100)::bigint AS cents FROM rental_funds r
      WHERE company_id=$1 AND operator_id=$2 AND method='cash' AND handover_id IS NULL
      AND id=ANY($3::int[]) ORDER BY id`,[company,who,ids]);
    const total = rows.reduce((sum,r)=>sum+Number(r.cents),0);
    if (rows.length!==ids.length || rows.some(r=>Number(r.cents)<=0) || body.cents!==total || total>999999999999) fail('RENTAL_STALE',409);
    const result = await db.query(`INSERT INTO rental_handovers(company_id,sender_id,amount,receipt_ids,net_lines)
      VALUES ($1,$2,$3,$4,$5) RETURNING id`,[company,who,(total/100).toFixed(2),ids,
        Object.fromEntries(rows.map(r=>[r.id,Number(r.cents)]))]);
    id = result.rows[0].id;
    await db.query('UPDATE rental_receipts SET handover_id=$1 WHERE company_id=$2 AND id=ANY($3::int[])',[id,company,ids]);
    await db.query("UPDATE rental_carryovers SET handover_id=$1 WHERE company_id=$2 AND id=ANY($3::int[]) AND status='confirmed'",[id,company,ids]);
    action = 'prepare';
  } else {
    const {rows:[batch]} = await db.query(`SELECT sender_id,status,(amount*100)::bigint AS cents FROM rental_handovers
      WHERE company_id=$1 AND id=$2 FOR UPDATE`,[company,id]);
    if (!batch) fail('NOT_FOUND',404);
    if (batch.status!=='pending') fail('RENTAL_STALE',409);
    action = body?.action;
    if (action==='received') {
      if (!manager || batch.sender_id===who) fail('RENTAL_RESTRICTED',403);
      if (body.cents!==Number(batch.cents)) fail('RENTAL_COUNT');
    } else if (action==='cancelled') {
      if (!manager && batch.sender_id!==who) fail('RENTAL_RESTRICTED',403);
      await db.query('UPDATE rental_carryovers SET handover_id=NULL WHERE company_id=$1 AND handover_id=$2',[company,id]);
      await db.query('UPDATE rental_receipts SET handover_id=NULL WHERE company_id=$1 AND handover_id=$2',[company,id]);
    } else fail('RENTAL_INVALID');
    await db.query(`UPDATE rental_handovers SET status=$3,resolved_by=$4,resolved_at=now()
      WHERE company_id=$1 AND id=$2`,[company,id,action,who]);
  }
  await writeAuditLog({client:db,companyId:company,userId:who,entityType:'rental_handover',entityId:id,
    action:'rental.'+action,meta:{cents:body.cents}});
  return id;
}
