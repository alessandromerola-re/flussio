import { balance, totalCents, yearOptions } from './rentalReceipts.js';

// A cash expense stays in its original till even after the net proceeds
// change hands. A reversal can be posted by a manager on another till.
export function cashHistory(outflows, receipts) {
  const byId = new Map(receipts.map(r => [r.id, r]));
  return outflows.flatMap(entry => {
    const source = byId.get(entry.items[0]?.receipt_id);
    if (source?.method !== 'cash') return [];
    const till = entry.kind === 'reverse' ? source.holder_id ?? source.operator_id : entry.actor_id;
    return [{ ...entry, till, tillName: till === entry.actor_id ? entry.actor_name : source.operator_name }];
  });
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
