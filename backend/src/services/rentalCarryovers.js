import { isDeepStrictEqual } from 'node:util';
import { fail, identifier } from './rentalRegistry.js';
import { apportion } from './rentalSettlements.js';
import { heldDeposit } from './rentalReceipts.js';
import { writeAuditLog } from './audit.js';

function cents(value) {
  if (!Number.isSafeInteger(value) || value<0 || value>999999999999) fail('RENTAL_INVALID');
  return value;
}
function note(value) {
  if (typeof value!=='string' || value.length>300 || /[\x00-\x1f]/.test(value)) fail('RENTAL_INVALID');
  return value.trim();
}
const optionalId = value => value==null ? null : identifier(value);

// Use the exact historical ownership order and the same rounding as settlements.
function allocate(unit,period,gross,expense,settled) {
  const shares=unit.ownership.find(h=>h.month<=period)?.shares || [];
  const weights=shares.map(s=>Math.round(Number(s.share)*10000));
  if (weights.reduce((a,b)=>a+b,0)!==1000000) return [];
  const parts=apportion(gross,weights);
  const fees=apportion(expense,parts);
  if (Object.keys(settled).some(id=>!shares.some(s=>String(s.party_id)===id))) fail('RENTAL_STALE',409);
  return shares.map(({party_id,share},i)=>{
    const paid=settled[party_id] || 0;
    const remaining=parts[i]-fees[i]-paid;
    if (remaining<0) fail('RENTAL_CARRY_AMOUNT');
    return {party_id,share,gross:parts[i],expense:fees[i],paid,cents:remaining};
  });
}

function prepare(input,contract,unit,state) {
  if (!input || typeof input!=='object' || Array.isArray(input)) fail('RENTAL_INVALID');
  const {period}=input;
  const deposit=period==='deposit';
  const gross=cents(input.gross);
  const expense=cents(input.expense);
  const returned=cents(input.returned);
  if (!gross || returned+expense>gross || (deposit ? expense : returned)) fail('RENTAL_CARRY_AMOUNT');
  if (typeof period!=='string' || (!deposit && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period))) fail('RENTAL_PERIOD');
  const entry=contract.opening?.entries[period];
  if (!deposit && (contract.opening?.status!=='confirmed' || entry?.state!=='paid' || entry.cents!==gross))
    fail('RENTAL_CARRY_MONTH',409);
  if (!input.settled || typeof input.settled!=='object' || Array.isArray(input.settled)) fail('RENTAL_INVALID');
  const settled={};
  for (const [id,value] of Object.entries(input.settled)) {
    if (deposit) fail('RENTAL_INVALID');
    settled[identifier(id)]=cents(value);
  }
  const distribution=deposit ? [] : allocate(unit,period,gross,expense,settled);
  const paid=Object.values(settled).reduce((a,b)=>a+b,0);
  const net=gross-expense-returned-paid;
  if (net<0 || (!distribution.length && paid)) fail('RENTAL_CARRY_AMOUNT');
  const source=note(input.source);
  const expense_note=note(input.expense_note);
  const counted=input.counted==null ? null : cents(input.counted);
  const account_id=net ? optionalId(input.account_id) : null;
  const holder_id=net ? optionalId(input.holder_id) : null;
  const account=state.payment_accounts.find(a=>a.id===account_id);
  const holder=state.operators.find(o=>o.enabled && o.id===holder_id);
  const mode=net ? input.mode : 'none';
  if (!['movement','balance','none'].includes(mode)) fail('RENTAL_INVALID');
  const movement_id=mode==='movement' ? optionalId(input.movement_id) : null;
  const details={period,gross,expense,returned,settled,source,expense_note,counted,account_id,holder_id,mode,movement_id};
  const problems=[];
  if (!source || (expense && !expense_note)) problems.push('RENTAL_CARRY_SOURCE');
  if (!deposit && !distribution.length) problems.push('RENTAL_CARRY_SHARES');
  if (counted!==net) problems.push('RENTAL_CARRY_COUNT');
  if (net && (!account || !holder || mode==='none' || (mode==='movement' && !movement_id)))
    problems.push('RENTAL_CARRY_LINK');
  const snapshot={unit:unit.name,property_id:unit.property_id,tenant:contract.tenant,
    location:[unit.complex,unit.building,unit.unit_number].filter(Boolean).join(' · '),
    account:account?.name ?? null,lines:deposit ? [] : [{month:period,cents:net}],
    source,expense_note,distribution,problems,paper:entry?.source ?? null,
    limit:Math.round(Number(contract.deposit)*100),revision:contract.revision};
  return {details,net,account,holder,snapshot};
}

// Use exactly the same eligibility rules for discovery and the locked confirmation.
const eligibleIncome=`FROM transactions t JOIN transaction_accounts a ON a.transaction_id=t.id
      WHERE t.company_id=$1 AND t.rental_code IS NULL AND t.type='income' AND t.date<=(now() AT TIME ZONE 'Europe/Rome')::date
        AND (t.property_id IS NULL OR t.property_id=$2) AND t.amount_total*100=$3
        AND a.account_id=$4 AND a.direction='in' AND a.amount=t.amount_total
        AND (SELECT count(*) FROM transaction_accounts WHERE transaction_id=t.id)=1`;

export async function carryMovements(db,company,params) {
  const account=identifier(params.account_id);
  const contract=identifier(params.contract_id);
  if (typeof params.cents!=='string' || !/^[1-9]\d{0,11}$/.test(params.cents)) fail('RENTAL_INVALID');
  const search=params.search ?? '';
  if (typeof search!=='string' || search.length>100) fail('RENTAL_INVALID');
  const {rows:[target]}=await db.query(`SELECT c.property_id FROM contracts c
    JOIN rental_terms r ON r.contract_id=c.id AND r.company_id=c.company_id
    JOIN accounts a ON a.company_id=c.company_id AND a.id=$3 AND a.is_active AND a.type IN ('cash','bank')
    WHERE c.company_id=$1 AND c.id=$2 AND r.tenant_id IS NOT NULL AND r.first_due IS NOT NULL`,
  [company,contract,account]);
  if (!target) fail('NOT_FOUND',404);
  const {rows}=await db.query(`SELECT t.id,to_char(t.date,'YYYY-MM-DD') AS date,
      left(t.description,160) AS description ${eligibleIncome}
    AND ($5='' OR t.id::text=ltrim($5,'#') OR strpos(lower(coalesce(t.description,'')),lower($5))>0)
    ORDER BY t.date DESC,t.id DESC LIMIT 51`,[company,target.property_id,Number(params.cents),account,search.trim()]);
  return {company_id:company,items:rows.slice(0,50),more:rows.length>50};
}

async function reconcile(db,company,state,contract,record) {
  const {details:d,net,snapshot,account}=record;
  if (snapshot.problems.length) fail(snapshot.problems[0],409);
  if (d.period==='deposit' && (d.gross>snapshot.limit ||
      net+await heldDeposit(db,company,contract.id)>snapshot.limit)) fail('RENTAL_DEPOSIT_LIMIT',409);
  if (!net) return;
  const {rows:[target]}=await db.query(`SELECT (balance*100)::bigint AS available FROM accounts
    WHERE company_id=$1 AND id=$2 AND type=$3 AND is_active FOR UPDATE`,[company,d.account_id,account.type]);
  if (!target) fail('RENTAL_ACCOUNT',409);
  const reserved=state.receipts.filter(r=>r.account_id===account.id).reduce((n,r)=>n+r.balance_cents,0);
  if (reserved+net>Number(target.available)) fail('RENTAL_CARRY_BALANCE',409);
  if (d.mode==='movement') {
    // Match a single, unassigned incoming transaction on the right account.
    // The existing rental_code protection prevents later edits and deletion.
    const found=await db.query(`SELECT t.id ${eligibleIncome} AND t.id=$5 FOR UPDATE OF t,a`,
    [company,contract.property_id,net,d.account_id,d.movement_id]);
    if (!found.rowCount) fail('RENTAL_CARRY_LINK',409);
  }
}

// The route holds the exclusive company lock through save, audit and response.
export async function saveCarry(db,company,user,body,state) {
  const who=Number(user.user_id);
  const manager=state.can_adjust_month;
  if (!body || body.company_id!==company || !['draft','confirm','cancel'].includes(body.action)
      || typeof body.request_key!=='string' || !/^[a-f0-9]{32}$/.test(body.request_key)
      || !Number.isInteger(body.version) || body.version<0) fail('RENTAL_INVALID');
  const {action,request_key:key}=body;
  if (!manager && (action!=='draft' || !state.can_collect)) fail('RENTAL_RESTRICTED',403);
  const {rows:[retry]}=await db.query(`SELECT carry_id,actor_id,request=$3::jsonb AS same
    FROM rental_carry_events WHERE company_id=$1 AND request_key=$2`,[company,key,body]);
  if (retry) {
    if (retry.actor_id!==who || !retry.same) fail('RENTAL_STALE',409);
    return {carry_id:retry.carry_id,replay:true};
  }
  const id=optionalId(body.id);
  const old=state.carryovers.find(r=>r.id===id);
  if (id && !old) fail('NOT_FOUND',404);
  if ((old?.version || 0)!==body.version || (!id && action!=='draft') || old?.status==='cancelled' ||
      (old?.status==='confirmed' && action!=='cancel')) fail('RENTAL_STALE',409);
  if (!manager && old && old.actor_id!==who) fail('RENTAL_RESTRICTED',403);
  const contract=state.contracts.find(c=>c.id===identifier(body.contract_id) && c.tenant_id && c.first_due);
  if (!contract || (old && old.contract_id!==contract.id)) fail('NOT_FOUND',404);
  const version=body.version+1;
  let carryId=id;
  let audit;
  if (action==='cancel') {
    const reason=note(body.reason);
    if (!reason) fail('RENTAL_REASON');
    const used=await db.query(`SELECT 1 FROM rental_outflow_items WHERE company_id=$1 AND carry_id=$2
      UNION ALL SELECT 1 FROM rental_handovers WHERE company_id=$1 AND $2=ANY(receipt_ids)`,[company,id]);
    if (used.rowCount) fail('RENTAL_COMMITTED',409);
    if (old.status==='confirmed' && old.movement_id) {
      await db.query('UPDATE transactions SET rental_code=NULL WHERE company_id=$1 AND id=$2 AND rental_code=$3',
        [company,old.movement_id,'SI-'+id]);
    }
    await db.query(`UPDATE rental_carryovers SET status='cancelled',movement_id=NULL,actor_id=$3,version=$4,updated_at=now()
      WHERE company_id=$1 AND id=$2`,[company,id,who,version]);
    audit={reason,before:old.details,net:old.cents};
  } else {
    const unit=state.units.find(u=>u.property_id===contract.property_id);
    const prepared=prepare(body.details,contract,unit,state);
    const {details:d,net,account,holder,snapshot}=prepared;
    if (old && d.period!==old.period) fail('RENTAL_STALE',409);
    if (!id && (await db.query(`SELECT 1 FROM rental_carryovers
      WHERE company_id=$1 AND contract_id=$2 AND period=$3 AND status<>'cancelled'`,
    [company,contract.id,d.period])).rowCount) fail('RENTAL_CARRY_DUPLICATE',409);
    if (!manager && d.holder_id && d.holder_id!==who) fail('RENTAL_RESTRICTED',403);
    if (account && holder && account.type==='bank' && !holder.manager) {
      snapshot.problems.push('RENTAL_CARRY_BANK');
    }
    const confirm=action==='confirm';
    if (confirm) {
      if (!isDeepStrictEqual(old.details,d) || !isDeepStrictEqual(snapshot,old.snapshot) ||
          old.operator_name!==(holder?.name ?? null) || old.method!==(account?.type ?? null))
        fail('RENTAL_STALE',409);
      await reconcile(db,company,state,contract,prepared);
    }
    const fields=[company,contract.id,d.period,confirm?'confirmed':'draft',version,d,snapshot,
      holder?.id ?? null,holder?.name ?? null,account?.id ?? null,confirm ? d.movement_id : null,
      account?.type ?? null,(net/100).toFixed(2),who];
    const saved=await db.query(id ? `UPDATE rental_carryovers SET status=$4,version=$5,details=$6,snapshot=$7,
      operator_id=$8,operator_name=$9,account_id=$10,movement_id=$11,method=$12,amount=$13,actor_id=$14,updated_at=now()
      WHERE company_id=$1 AND contract_id=$2 AND period=$3 AND id=$15 RETURNING id` :
      `INSERT INTO rental_carryovers(company_id,contract_id,period,status,version,details,snapshot,operator_id,
        operator_name,account_id,movement_id,method,amount,actor_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
      id ? [...fields,id] : fields);
    carryId=saved.rows[0].id;
    if (confirm && d.movement_id) await db.query('UPDATE transactions SET rental_code=$3 WHERE company_id=$1 AND id=$2',
      [company,d.movement_id,'SI-'+carryId]);
    audit={before:old?.details,after:d,net,distribution:snapshot.distribution};
  }
  await db.query(`INSERT INTO rental_carry_events(company_id,request_key,carry_id,version,actor_id,request)
    VALUES ($1,$2,$3,$4,$5,$6)`,[company,key,carryId,version,who,body]);
  await writeAuditLog({client:db,companyId:company,userId:who,entityType:'rental_carry',entityId:carryId,
    action:'rental.carry.'+action,meta:{contract:contract.id,version,...audit}});
  return {carry_id:carryId};
}
