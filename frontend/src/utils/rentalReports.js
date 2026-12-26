import { filterPositions, groupBalances } from './rentalBalances.js';
import { keyOf, unitGroups } from './rentalLocations.js';
import { totalCents } from './rentalReceipts.js';
import { ownerStatement } from './rentalReview.js';

// Debt belongs to the lease. A change of owner narrows the eligible months,
// never the amount owed by the tenant for those months.
export function arrearsReport(positions, parties, filters, partyName) {
  const relevant = filterPositions(positions, parties, filters, partyName);
  const groups = keyOf(filters.search) ? unitGroups(relevant.map(p=>p.unit),filters.search,filters.other) : null;
  const rows = groupBalances(groups ? relevant.filter(p=>groups.includes(p.unit)) : relevant, line => !line.current)
    .filter(p => !p.review && (!filters.status || p.ended === (filters.status === 'ended')))
    .map(p => ({ ...p, cents: totalCents(p.lines) }));
  if (filters.order === 'amount') rows.sort((a,b) => b.cents - a.cents);
  return {
    rows, groups,
    cents: totalCents(rows),
    months: rows.reduce((n,p) => n + p.lines.length, 0),
    ended: totalCents(rows.filter(p => p.ended)),
  };
}

function totals(rows) {
  const sum = key => rows.reduce((n,row) => n + row[key], 0);
  return { gross: sum('gross'), expense: sum('expense'), paid: sum('paid'), cents: totalCents(rows) };
}

// Slice the *allocated lines*, not the receipt or the payout. A single
// payout may cover different properties, months and receipts. Prior paper
// payments reduce the opening balance before the actual payout.
export function periodicStatements(registry, owner, from, to) {
  if (from && to && from > to) return null;
  const receipts = new Map(registry.receipts.map(r => [r.id, r]));
  const owners = new Map();
  for (const item of ownerStatement(registry,owner).items) {
    const receipt = receipts.get(item.receipt_id);
    if (!receipt || receipt.reversed || receipt.kind === 'deposit') continue;
    const lines = item.lines.filter(l => (!from || l.month >= from) && (!to || l.month <= to))
      .map(line => ({
        ...line, prior: line.paid || 0,
        paid: (line.paid || 0) + (item.payout ? line.cents : 0),
        cents: item.payout ? 0 : line.cents,
      }));
    if (!lines.length) continue;
    if (!owners.has(item.owner_id)) owners.set(item.owner_id, []);
    owners.get(item.owner_id).push({
      receipt, lines, payout: item.payout, ...totals(lines),
    });
  }
  return Array.from(owners, ([id, rows]) => {
    rows.sort((a,b) => a.receipt.snapshot.unit.localeCompare(b.receipt.snapshot.unit, 'it', {numeric:true})
      || a.lines[0].month.localeCompare(b.lines[0].month) || a.receipt.id - b.receipt.id);
    return {
      id, rows, ...totals(rows),
      cash: totalCents(rows.filter(r => r.receipt.method === 'cash')),
      bank: totalCents(rows.filter(r => r.receipt.method === 'bank')),
    };
  });
}
