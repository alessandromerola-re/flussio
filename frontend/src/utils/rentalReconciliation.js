import { balance, receiptIndex, totalCents } from './rentalReceipts.js';
import { openingPlan } from './rentalOpening.js';
import { sharesAt } from './rentalRegister.js';

export function managerTasks(registry, positions) {
  const { today, units, receipts = [], handovers = [], carryovers = [] } = registry;
  const paid = receiptIndex(receipts);
  const end = new Date(today+'T00:00:00Z');
  end.setUTCDate(end.getUTCDate()+30);
  const through = end.toISOString().slice(0,10);
  const history=[], ended=[], expiring=[], anomalies=[];
  for (const p of positions) {
    const { contract:c, review, lines }=p;
    if (review) anomalies.push(p);
    if (c.end_date>=today && c.end_date<=through) expiring.push(p);
    const overdue=lines.filter(line=>!line.current);
    if (p.ended && overdue.length) ended.push({...p,lines:overdue,cents:totalCents(overdue)});
    const sheet=c.opening;
    if (!sheet || sheet.status==='cancelled' || !c.first_due || !c.tenant_id) continue;
    const pending=openingPlan(c,sheet.cutoff,paid,sheet.entries)
      .filter(row=>!row.receipt && (sheet.status==='draft' || ['openingBlank','toCheck'].includes(row.kind)));
    if (pending.length || sheet.status==='draft') history.push({...p,lines:pending});
  }
  for (const carry of carryovers) if (carry.status==='draft') history.push({carry});
  const incomplete=units.filter(u=>{
    const shares=sharesAt(u,today.slice(0,7));
    return u.is_active!==false && shares.reduce((n,s)=>n+Math.round(Number(s.share)*10000),0)!==1000000;
  });
  return {
    pending:handovers.filter(h=>h.status==='pending'), incomplete, history, anomalies,
    expiring:expiring.sort((a,b)=>a.contract.end_date.localeCompare(b.contract.end_date)),
    ended:ended.sort((a,b)=>b.cents-a.cents),
  };
}

// Keep the document journal, the live custodial balances and the linked
// first-note entries independent. A handover only changes custody.
// RentalsPage has already merged opening_funds into receipts exactly once.
export function reconcileRentals(registry) {
  const { receipts=[], outflows=[], rental_postings:postings, carryovers=[], handovers=[] }=registry;
  const known=Array.isArray(postings);
  const accounts=new Map(), issues=[];
  const sources=new Map(receipts.map(r=>[r.id,r]));
  const carries=new Map(carryovers.map(c=>[c.id,c]));
  const expected=new Map(), debits=new Map();
  const names=new Map((registry.payment_accounts || []).map(a=>[a.id,a.name]));
  function account(id,method,name) {
    if (!accounts.has(id)) accounts.set(id,{id,method,name:names.get(id) || name || '#'+id,
      expected:0, custody:0, posted:0, included:0});
    return accounts.get(id);
  }
  const rows=[];
  function document(item,acc,kind,cents,entry) {
    const row={...entry,kind,cents,account:acc};
    rows.push(row);
    acc.expected+=cents;
    if (kind==='included') {
      acc.included+=cents;
      return;
    }
    if (!item.movement_id || expected.has(item.movement_id)) issues.push({...row,reason:'checkLink'});
    else expected.set(item.movement_id,row);
  }
  for (const r of receipts) {
    const acc=account(r.account_id,r.method,r.snapshot.account);
    const included=r.carry && carries.get(r.id)?.details.mode==='balance';
    const kind=r.carry ? (included?'included':'linked') : r.kind==='deposit'?'deposits':'rents';
    document(r,acc,kind,r.cents,{receipt:r});
    if (included && r.movement_id) issues.push({receipt:r,reason:'checkLink'});
    if (!r.reversed) acc.custody+=balance(r);
  }
  for (const op of outflows) {
    const first=sources.get(op.items[0]?.receipt_id);
    const acc=account(op.account_id,first?.method,first?.snapshot.account);
    document(op,acc,op.kind,-op.cents,{operation:op});
    if (totalCents(op.items)!==op.cents || op.items.some(i=>sources.get(i.receipt_id)?.account_id!==op.account_id))
      issues.push({operation:op,reason:'checkItems'});
    for (const i of op.items) debits.set(i.receipt_id,(debits.get(i.receipt_id)||0)+i.cents);
  }
  for (const r of receipts) {
    const residual=r.cents-(debits.get(r.id)||0);
    if (residual<0 || residual!==balance(r) || (r.reversed && residual!==0))
      issues.push({receipt:r,reason:'checkResidue'});
  }
  for (const h of handovers.filter(h=>h.status==='pending')) {
    const assigned=h.receipt_ids.map(id=>sources.get(id));
    if (assigned.some(r=>!r?.pending || r.handover_id!==h.id || r.method!=='cash') ||
        assigned.reduce((n,r)=>n+balance(r),0)!==h.cents)
      issues.push({handover:h,reason:'checkBatch'});
  }
  for (const post of postings || []) {
    const row=expected.get(post.id);
    const doc=row?.receipt || row?.operation;
    const line=post.entries[0], income=!!row?.receipt;
    if (!row || post.code!==doc.code || post.type!==(income?'income':'expense') ||
        post.cents!==doc.cents || post.entries.length!==1 || line.account_id!==row.account.id ||
        line.method!==row.account.method || line.direction!==(income?'in':'out') || line.cents!==doc.cents)
      issues.push({...row,posting:post,reason:'checkLink'});
    expected.delete(post.id);
    for (const e of post.entries) {
      account(e.account_id,e.method).posted+=e.direction==='in'?e.cents:-e.cents;
    }
  }
  if (known) for (const row of expected.values()) issues.push({...row,reason:'checkLink'});
  const list=[...accounts.values()];
  function summary(subset) {
    const sum=fn=>subset.reduce((n,a)=>n+fn(a),0);
    const expected=sum(a=>a.expected), custody=sum(a=>a.custody);
    const journal=known ? sum(a=>a.posted+a.included) : null;
    // Opposite errors on two accounts must never produce a green result.
    const gap=known ? sum(a=>Math.abs(a.expected-a.posted-a.included)) : null;
    const custodyGap=sum(a=>Math.abs(a.expected-a.custody));
    return {expected,custody,journal,gap,custodyGap};
  }
  const byMethod=method=>summary(list.filter(a=>a.method===method));
  const totals=summary(list);
  return {rows,issues,known,totals,cash:byMethod('cash'),bank:byMethod('bank'),
    accounts:list.map(a=>({...a,...summary([a])})),
    ok:known && !issues.length && !totals.gap && !totals.custodyGap};
}
