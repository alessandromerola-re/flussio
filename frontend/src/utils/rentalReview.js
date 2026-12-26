import { balance, dayLabel, monthLabel, totalCents, yearOptions } from './rentalReceipts.js';
import { matches } from './rentalLocations.js';

// A cash expense stays in its original till even after the net proceeds
// change hands. A reversal can be posted by a manager on another till.
export function cashHistory(outflows, receipts, operators = []) {
  const byId = new Map(receipts.map(r => [r.id, r]));
  return outflows.flatMap(entry => {
    const source = byId.get(entry.items[0]?.receipt_id);
    if (source?.method !== 'cash') return [];
    const till = entry.kind === 'reverse' ? source.holder_id ?? source.operator_id : entry.actor_id;
    const tillName = till === entry.actor_id ? entry.actor_name : till === source.operator_id
      ? source.operator_name : operators.find(o=>o.id===till)?.name;
    return [{ ...entry, till, tillName }];
  });
}

export function cashTotals(rows) {
  const total = rows.reduce((sum,r)=>sum+balance(r),0);
  const reserved = rows.filter(r=>r.pending).reduce((sum,r)=>sum+balance(r),0);
  return { total, reserved, available:total-reserved };
}

// Use the civil day returned by the company, independent of the device zone
// and of changes between summer time and standard time.
export function issueWindow(today, {period,from,to}) {
  if (period==='today' || period==='yesterday') {
    if (!today) return {invalid:true};
    const date=new Date(today+'T00:00:00Z');
    if (period==='yesterday') date.setUTCDate(date.getUTCDate()-1);
    const day=date.toISOString().slice(0,10);
    return {start:day,end:day};
  }
  if (period==='period') return {start:from,end:to,invalid:!from || !to || from>to};
  return {};
}

export function inWindow(day, {start,end,invalid}) {
  return !invalid && (!start || day>=start) && (!end || day<=end);
}

// Reprint follows the current result set. A reversal can never become
// printable again, even if it is the only result.
export function latestReceipt(rows) {
  return rows.reduce((last,r)=>{
    if (r.carry || r.reversed) return last;
    return !last || r.issued_on>last.issued_on ||
      (r.issued_on===last.issued_on && r.id>last.id) ? r : last;
  },null);
}

// Use the original allocation on posted payouts and the server preview for
// outstanding shares. They are disjoint by (owner, receipt), across all years.
export function ownerStatement(registry, owner, matchesOwner = ()=>true) {
  const selected = row => (!owner || row.owner_id===Number(owner)) && matchesOwner(row.owner_id);
  const due = (registry.owner_due || []).filter(selected);
  const history = (registry.outflows || []).filter(f=>f.kind==='payout' && selected(f));
  const costsOnly = (registry.owner_expenses_only || []).filter(selected);
  // A payout can cover several receipts. Keep the amount of each item, not
  // the whole payout, next to the frozen lines for that owner and receipt.
  const settled = history.flatMap(payout=>payout.items.map(item=>({
    ...item, owner_id:payout.owner_id, payout,
  })));
  const items = [...due,...settled,...costsOnly].map(item=>({
    ...item,
    collectedShare:item.lines.reduce((n,l)=>n+l.gross,0),
    costs:item.lines.reduce((n,l)=>n+l.expense,0),
    paidOut:(item.payout ? item.cents : 0)+item.lines.reduce((n,l)=>n+(l.paid || 0),0),
    toPay:item.payout ? 0 : item.cents ?? 0,
  }));
  const sum = key => items.reduce((n,item)=>n+item[key],0);
  return { due, history, costsOnly, items, paid:sum('paidOut'), net:sum('toPay'),
    gross:sum('collectedShare'), expenses:sum('costs') };
}

// An exact month searches competence only. A complete day searches issue
// dates, and a movement number is exact even when other IDs share its prefix.
export function searchReceipts(rows, search, locale) {
  const query = search.trim().toLowerCase().replace(/\s+/g,' ');
  const names = new Intl.DateTimeFormat(locale,{month:'long'});
  const months = Array.from({length:12},(_,i)=>names.format(new Date(2000,i,1)).toLowerCase());
  const [name,year,...tail] = query.split(' ');
  const named = months.indexOf(name);
  const numeric = /^(0?[1-9]|1[0-2])\/(\d{4})$/.exec(query);
  const iso = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(query);
  const period = numeric || iso || (named>=0 && !tail.length && (!year || /^\d{4}$/.test(year)));
  const inPeriod = ({month}) => numeric ? monthLabel(month)===numeric[1].padStart(2,'0')+'/'+numeric[2]
    : iso ? month===query : Number(month.slice(5,7))===named+1 && (!year || month.startsWith(year));
  const movement = /^#?(\d+)$/.exec(query);
  const filtered = rows.filter(r=>{
    if (period) return r.kind!=='deposit' && r.snapshot.lines.some(inPeriod);
    if (movement) return String(r.movement_id)===movement[1];
    return matches(query,[r.code,r.operator_name,r.snapshot.tenant,r.snapshot.unit,
      r.snapshot.location,dayLabel(r.issued_on),r.issued_on,'#'+r.movement_id,
      ...r.snapshot.lines.flatMap(l=>[monthLabel(l.month),months[Number(l.month.slice(5))-1],l.month])]);
  });
  const competence = period ? totalCents(filtered.filter(r=>!r.reversed).flatMap(r=>r.snapshot.lines.filter(inPeriod))) : null;
  return { filtered, competence };
}

export function receiptTotals(rows) {
  const valid = rows.filter(r => !r.reversed);
  return {
    count: valid.length,
    valid: totalCents(valid),
    voided: totalCents(rows.filter(r => r.reversed)),
    held: valid.filter(r => r.kind === 'deposit').reduce((n,r) => n + balance(r), 0),
  };
}

// Only propose unpaid, non-zero months up to the last explicit selection.
// Skip settled months even when a selection crosses New Year.
export function paymentRange(contract, index, oldest, chosen) {
  const start = oldest?.month || chosen[0]?.month;
  const end = chosen.at(-1)?.month;
  if (!start || !end || start >= end) return { range: chosen, gaps: [] };
  const range = [];
  for (let year = Number(start.slice(0,4)); year <= Number(end.slice(0,4)); year++) {
    range.push(...yearOptions(contract, year, index).filter(l => l.available && l.month >= start && l.month <= end));
  }
  const picked = new Set(chosen.map(l => l.month));
  return { range, gaps: range.filter(l => !picked.has(l.month)) };
}
