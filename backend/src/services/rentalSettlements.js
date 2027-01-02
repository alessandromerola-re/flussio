import { isDeepStrictEqual } from 'node:util';
import { fail, identifier } from './rentalRegistry.js';
import { newCode, postMovement } from './rentalReceipts.js';
import { writeAuditLog } from './audit.js';

// Largest remainders with a deterministic tie break. Multiplication can exceed
// Number.MAX_SAFE_INTEGER even when both the receipt and each weight fit.
export function apportion(total, weights) {
  const scale = weights.reduce((sum,n)=>sum+BigInt(n),0n);
  const fractions = weights.map((weight,index)=>{
    const value = BigInt(total)*BigInt(weight);
    return { index, cents:Number(value/scale), remainder:value%scale };
  });
  const missing = total - fractions.reduce((sum,x)=>sum+x.cents,0);
  const ranked = [...fractions].sort((a,b)=>Number(b.remainder-a.remainder) || a.index-b.index);
  for (let i=0;i<missing;i++) ranked[i].cents++;
  return fractions.map(x=>x.cents);
}

// A cost is attached to one cash receipt. Spread it first over the months,
// then over the owners entitled in each month, never over security deposits.
function splitReceipt(r, periods, expenses) {
  if (r.carry) {
    // At opening only the unsettled share enters the payable balance.
    const shares=r.snapshot.distribution;
    const costs=apportion(expenses,shares.map(s=>s.cents));
    return new Map(shares.map((s,i)=>[s.party_id,[{month:r.snapshot.lines[0].month,
      share:s.share,gross:s.gross,paid:s.paid,expense:s.expense+costs[i],cents:s.cents-costs[i]}]]));
  }
  const months = r.snapshot.lines;
  const costs = apportion(expenses,months.map(m=>m.cents));
  const result = new Map();
  for (const [i,line] of months.entries()) {
    const shares = periods.find(p=>p.month<=line.month)?.shares;
    if (!shares?.length) return null;
    const weights = shares.map(s=>Math.round(Number(s.share)*10000));
    if (weights.reduce((sum,n)=>sum+n,0)!==1000000) return null;
    const gross = apportion(line.cents,weights);
    const fees = apportion(costs[i],gross);
    shares.forEach((s,j)=>{
      const row = { month:line.month, share:s.share, gross:gross[j], expense:fees[j], cents:gross[j]-fees[j] };
      if (!result.has(s.party_id)) result.set(s.party_id,[]);
      result.get(s.party_id).push(row);
    });
  }
  return result;
}

export function financialView(state, statementHolder = null) {
  // A read-only delegate sees the manager's distribution, never a distribution
  // of the cash the delegate still needs to hand over. No write uses this view.
  const delegated = !state.can_adjust_month && state.can_view_statements && statementHolder != null;
  const holder = delegated ? statementHolder : state.operator_id;
  // Old 6B payouts stored gross minus the amount settled on paper. Restore
  // the breakdown for display from the frozen source, never today's shares.
  const carryById = new Map(state.receipts.filter(r=>r.carry).map(r=>[r.id,r]));
  const entries = new Map();
  for (const operation of state.outflows) {
    for (const item of operation.items) {
      const source=carryById.get(item.receipt_id);
      if (source && operation.kind==='payout') {
        const share=source.snapshot.distribution.find(s=>s.party_id===operation.owner_id);
        if (share) for (const line of item.lines) {
          if (line.paid==null && line.gross===share.gross-share.paid) {
            line.gross=share.gross;
            line.paid=share.paid;
          }
        }
      }
      if (!entries.has(item.receipt_id)) entries.set(item.receipt_id,[]);
      entries.get(item.receipt_id).push({ kind:operation.kind, owner:operation.owner_id, cents:item.cents });
    }
  }
  const units = new Map(state.units.map(u=>[u.property_id,u]));
  const due = [];
  // A share entirely consumed by costs has neither a payout nor a payable
  // balance. Keep its breakdown for the manager's statement only.
  const expensesOnly = [];
  for (const r of state.receipts) {
    const rows = entries.get(r.id) || [];
    r.reversed = rows.some(x=>x.kind==='reverse');
    r.balance_cents = r.cents-rows.reduce((sum,x)=>sum+x.cents,0);
    r.expenses = rows.filter(x=>x.kind==='expense').reduce((sum,x)=>sum+x.cents,0);
    r.settled = rows.some(x=>x.kind==='payout');
    if (r.reversed || r.pending || r.kind==='deposit' || !(state.can_adjust_month || delegated)) continue;
    if (!r.balance_cents && !r.expenses && !r.carry) continue;
    // An operator who spent the entire receipt has nothing left to hand over.
    // Report the costs, but never release another till's money for payment.
    const spentInFull = r.balance_cents===0 && r.expenses===r.cents;
    if (r.method==='cash' && r.holder_id!==holder && !spentInFull) continue;
    const split = splitReceipt(r,units.get(r.snapshot.property_id)?.ownership || [],r.expenses);
    if (!split) { if (r.balance_cents || spentInFull) r.missing_shares=true; continue; }
    for (const [owner_id,lines] of split) {
      if (rows.some(x=>x.owner===owner_id)) continue;
      const cents = lines.reduce((sum,l)=>sum+l.cents,0);
      if (cents>0) due.push({receipt_id:r.id,owner_id,account_id:r.account_id,cents,lines});
      else if (lines.some(l=>l.expense || l.paid)) expensesOnly.push({receipt_id:r.id,owner_id,lines});
    }
  }
  if (delegated) {
    // Keep payouts separate from personal cash history. Never include ledger
    // links, private notes, operator names or other users' cash books.
    state.statement_payments = state.outflows.filter(f=>f.kind==='payout')
      .map(({kind,owner_id,owner_name,code,issued_on,items})=>({kind,owner_id,owner_name,code,issued_on,items}));
  }
  // Calculate custody from every entry, but only expose an operator's own history.
  if (!state.can_adjust_month) state.outflows=state.outflows.filter(f=>f.actor_id===state.operator_id);
  if (state.can_adjust_month || delegated) state.owner_expenses_only=expensesOnly;
  state.owner_due=due;
  return state;
}

const categories = {
  reverse:'Storni locazioni', expense:'Spese di cassa locazioni',
  refund:'Cauzioni restituite', payout:'Versamenti ai proprietari',
};

function normalize(body) {
  if (!body || typeof body.kind!=='string' || !Object.hasOwn(categories,body.kind) ||
      !Number.isSafeInteger(body.cents) || body.cents<=0 || body.cents>999999999999 ||
      typeof body.request_key!=='string' || !/^[0-9a-f]{32}$/.test(body.request_key)) fail('RENTAL_INVALID');
  const {kind,cents,request_key} = body;
  const reason = body.reason ?? '';
  if (typeof reason!=='string' || reason.length>300 || /[\x00-\x1F]/.test(reason) ||
      (['reverse','expense'].includes(kind) && !reason.trim())) fail('RENTAL_REASON');
  if (kind==='payout') {
    if (!Array.isArray(body.selections) || !body.selections.length || body.selections.length>500) fail('RENTAL_INVALID');
    const selections = body.selections.map(s=>({ receipt_id:identifier(s?.receipt_id),lines:s.lines }));
    if (new Set(selections.map(x=>x.receipt_id)).size!==selections.length) fail('RENTAL_INVALID');
    return {kind,cents,request_key,reason:reason.trim(),owner_id:identifier(body.owner_id),selections};
  }
  return {kind,cents,request_key,reason:reason.trim(),receipt_id:identifier(body.receipt_id)};
}

// All financial writes run under the same company lock as collections and
// handovers. Recompute amounts and custody from the server snapshot.
export async function disburse(db,company,body,state) {
  const input = normalize(body);
  const {kind,cents,reason,owner_id,request_key} = input;
  const who = state.operator_id;
  if (kind==='expense' ? !state.can_collect : !state.can_adjust_month) fail('RENTAL_RESTRICTED',403);
  const {rows:[prior]} = await db.query(`SELECT id,actor_id,request_body=$3::jsonb AS same
    FROM rental_outflows WHERE company_id=$1 AND request_key=$2`,[company,request_key,input]);
  if (prior) {
    if (!prior.same || prior.actor_id!==who) fail('RENTAL_STALE',409);
    return {id:prior.id,replay:true};
  }
  const byId = new Map(state.receipts.map(r=>[r.id,r]));
  const items = (input.selections || [input]).map(selected=>{
    const r = byId.get(selected.receipt_id);
    if (!r) fail('NOT_FOUND',404);
    if (r.reversed || r.pending || !r.balance_cents) fail('RENTAL_COMMITTED',409);
    if (kind==='payout') {
      const row = state.owner_due.find(x=>x.owner_id===owner_id && x.receipt_id===r.id);
      if (!row || !isDeepStrictEqual(row.lines,selected.lines)) fail('RENTAL_STALE',409);
      return {r, cents:row.cents, lines:row.lines};
    }
    if (cents>r.balance_cents || r.settled) fail('RENTAL_COMMITTED',409);
    if (kind==='reverse' && (r.carry || r.balance_cents!==r.cents || cents!==r.cents)) fail('RENTAL_COMMITTED',409);
    if (kind==='expense' && (r.kind!=='rent' || r.method!=='cash' || r.holder_id!==who)) fail('RENTAL_CASH_SOURCE',409);
    if (kind==='refund' && (r.kind!=='deposit' || (r.method==='cash' && r.holder_id!==who))) fail('RENTAL_CASH_SOURCE',409);
    return {r,cents,lines:r.snapshot.lines};
  });
  const receipt = items[0].r;
  const account = receipt.account_id;
  if (items.some(x=>x.r.account_id!==account) || items.reduce((sum,x)=>sum+x.cents,0)!==cents) fail('RENTAL_STALE',409);
  const owner = owner_id && state.parties.find(p=>p.id===owner_id);
  const ownerName = owner ? owner.business_name || [owner.last_name,owner.first_name].filter(Boolean).join(' ') : null;
  const actor = state.operators.find(o=>o.id===who);
  if (!actor || (owner_id && !owner)) fail('RENTAL_RESTRICTED',403);
  const target = await db.query(`SELECT id FROM accounts WHERE company_id=$1 AND id=$2 AND type=$3 AND is_active FOR UPDATE`,
    [company,account,receipt.method]);
  if (!target.rowCount) fail('RENTAL_ACCOUNT',409);
  const code='U-'+await newCode(db,state.today.slice(0,4),{outflow:true});
  const amount=(cents/100).toFixed(2);
  // Cash expenses have no inferred counterparty. A reversal follows the source
  // document, even if a different tenant now rents the same property.
  let contact_id = owner?.contact_id ?? null;
  if (kind==='reverse' || kind==='refund') {
    contact_id=receipt.snapshot.contact_id ??
      state.parties.find(p=>p.id===state.contracts.find(c=>c.id===receipt.contract_id)?.tenant_id)?.contact_id ?? null;
  }
  const lease = {contact_id,tenant:ownerName || receipt.snapshot.tenant,unit:items.length===1 ? receipt.snapshot.unit : null,
    property_id:items.every(x=>x.r.snapshot.property_id===receipt.snapshot.property_id) ? receipt.snapshot.property_id : null};
  const description=[categories[kind],reason,...items.map(x=>x.r.code)].filter(Boolean);
  const movement = await postMovement(db,company,who,account,state.today,code,lease,amount,description,categories[kind],'expense');
  const {rows:[op]} = await db.query(`INSERT INTO rental_outflows
    (company_id,kind,actor_id,actor_name,owner_id,owner_name,reason,code,issued_on,amount,request_key,request_body,account_id,movement_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
  [company,kind,who,actor.name,owner_id,ownerName,reason,code,state.today,amount,request_key,input,account,movement]);
  await db.query(`INSERT INTO rental_outflow_items(company_id,outflow_id,receipt_id,carry_id,amount,detail)
    SELECT $1,$2,x.receipt,x.carry,x.cents/100.0,x.lines FROM jsonb_to_recordset($3::jsonb)
      AS x(receipt int,carry int,cents bigint,lines jsonb)`,
  [company,op.id,JSON.stringify(items.map(x=>({[x.r.carry?'carry':'receipt']:x.r.id,cents:x.cents,lines:x.lines})))]);
  if (kind==='reverse') {
    await db.query('DELETE FROM rental_paid_months WHERE company_id=$1 AND receipt_id=$2',[company,receipt.id]);
  }
  await writeAuditLog({client:db,companyId:company,userId:who,entityType:'rental_outflow',entityId:op.id,
    action:'rental.'+kind,meta:{code,movement,cents,owner_id,reason,receipts:items.map(x=>x.r.id)}});
  return op;
}
