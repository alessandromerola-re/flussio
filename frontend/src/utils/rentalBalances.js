import { openingMark } from './rentalOpening.js';
import { matchesUnit, keyOf, unitGroups } from './rentalLocations.js';
import { monthKey, monthlyPlan, sharesAt, registerRows } from './rentalRegister.js';
import { receiptIndex, totalCents } from './rentalReceipts.js';

// Check the full managed intervals before filtering, including future
// overlaps. Only generate outstanding instalments through the company date.
export function balances(registry) {
  const cutoff = registry.today?.slice(0,7);
  const paid = receiptIndex(registry.receipts);
  const units = new Map(registry.units.map(u => [u.property_id,u]));
  const intervals = new Map();
  const positions = [];
  for (const contract of registry.contracts || []) {
    const unit = units.get(contract.property_id);
    if (!unit) continue;
    const start = (contract.first_due || contract.start_date)?.slice(0,7);
    const end = contract.end_date?.slice(0,7);
    const ended = !!end && contract.end_date < registry.today;
    const invalid = !start || !contract.start_date || start < contract.start_date.slice(0,7) ||
      (end && (end < start || contract.end_date < contract.start_date));
    const reason = invalid ? 'RENTAL_PERIOD' : !contract.first_due || !contract.tenant_id ? 'legacyContract'
      : contract.monthly_rent==null ? 'RENTAL_AMOUNT' : '';
    const position = { contract, unit, ended, review:Boolean(reason), reason, lines: [] };
    positions.push(position);
    if (invalid) continue;
    if (!intervals.has(contract.property_id)) intervals.set(contract.property_id,[]);
    intervals.get(contract.property_id).push({start,end:end || '9999-12',position});
    if (!cutoff || reason || start > cutoff) continue;
    const until = end && end < cutoff ? end : cutoff;
    for (let year=Number(start.slice(0,4)); year<=Number(until.slice(0,4)); year++) {
      monthlyPlan(contract,year).forEach((cents,i) => {
        const month = monthKey(year,i+1);
        if (month>until || cents===undefined) return;
        if (cents===null) {
          position.review = true;
          position.reason ||= 'RENTAL_AMOUNT';
        }
        if (cents>0 && !paid.has(contract.id+'/'+month)) {
          const mark = openingMark(contract,month);
          if (mark==='toCheck' || mark==='openingDraft') position.pendingOpening=true;
          if (!mark) position.lines.push({ month, cents, current:month===cutoff });
        }
      });
    }
  }
  for (const leases of intervals.values()) {
    let latestEnd;
    for (const lease of leases.sort((a,b)=>a.start.localeCompare(b.start))) {
      if (latestEnd && lease.start<=latestEnd.end) {
        latestEnd.position.review = lease.position.review = true;
        latestEnd.position.reason = lease.position.reason = 'overlap';
      }
      if (!latestEnd || lease.end>latestEnd.end) latestEnd=lease;
    }
  }
  for (const p of positions) if (p.review) p.lines = [];
  return positions;
}

export function filterPositions(positions, parties, {park,building,owner,search}, partyName) {
  const byId = new Map(parties.map(p=>[p.id,partyName(p)]));
  return positions.flatMap(position => {
    const { contract:c, unit:u } = position;
    if ((park && keyOf(u.complex)!==park) || (building && keyOf(u.building)!==building)) return [];
    const shares = u.ownership?.length ? u.ownership.flatMap(p=>p.shares) : u.shares || [];
    if (owner) {
      const start = (c.first_due || c.start_date || '1900-01').slice(0,7);
      const end = c.end_date?.slice(0,7) || '9999-12';
      const months = [start,...(u.ownership || []).map(p=>p.month).filter(m=>m>start && m<=end)];
      if (!months.some(m=>sharesAt(u,m).some(s=>s.party_id===Number(owner)))) return [];
    }
    if (!matchesUnit(search || '', u, [
      c.tenant,...(c.plates||[]),...shares.map(s=>byId.get(s.party_id))])) return [];
    const lines = owner ? position.lines.filter(l=>sharesAt(u,l.month).some(s=>s.party_id===Number(owner))) : position.lines;
    return [{ ...position, lines }];
  });
}

// The grid covers one year, balances cover all years. Resolve the match group
// once across both, including vacant units and non-collectible contracts.
export function registerMatches(registry, positions, year, filters, partyName) {
  const visible = row => !filters.free || filters.free.has(row.unit.property_id);
  const rows = registerRows(registry, year, filters, partyName).filter(visible);
  const filtered = filterPositions(positions.filter(visible), registry.parties, filters, partyName);
  const paid = receiptIndex(registry.receipts);
  // An unresolved paper month is not a problem with the entire lease. Look at
  // the actual year and owner cells, with the same receipt priority as the grid.
  for (const row of rows) {
    if (!row.contract?.opening) continue;
    row.pendingOpening = row.months.some((cents,i)=>{
      if (!cents) return false;
      const month = monthKey(year,i+1);
      if (paid.has(row.contract.id+'/'+month)) return false;
      const mark = openingMark(row.contract,month);
      return mark==='toCheck' || mark==='openingDraft';
    });
  }
  // Resolve exact box numbers first. A status filter must never silently
  // replace an exact match with an unrelated partial match.
  const groups = keyOf(filters.search) ? unitGroups([...rows, ...filtered].map(row => row.unit), filters.search, filters.other) : undefined;
  const status = filters.balanceFilter;
  const matchingUnits = new Set();
  if (status==='unitsReview') {
    for (const p of filtered) if (p.review) matchingUnits.add(p.unit.property_id);
    for (const row of rows) if (row.pendingOpening) matchingUnits.add(row.unit.property_id);
  } else if (status) {
    for (const p of filtered) {
      if (p.lines.some(l=>status==='unitsCurrent' ? l.current : !l.current)) matchingUnits.add(p.unit.property_id);
    }
  }
  const selected = row => (!groups || groups.includes(row.unit)) && (!status || matchingUnits.has(row.unit.property_id));
  return { groups, paid, rows: rows.filter(selected), filtered: filtered.filter(selected) };
}

export function groupBalances(positions, select) {
  return positions.flatMap(p => {
    const lines = p.lines.filter(select);
    return lines.length ? [{...p,lines}] : [];
  }).sort((a,b)=>a.lines[0].month.localeCompare(b.lines[0].month));
}

// Match the server's largest-remainder allocation, independently per month.
// Return null when there is no reliable forecast for the selected owner.
export function forecastLines(row, year, owner) {
  if (row.total == null) return null;
  const lines = [];
  for (const [i,cents] of row.months.entries()) {
    if (!cents) continue;
    const month = monthKey(year,i+1);
    const shares = sharesAt(row.unit,month);
    const weights = shares.map(s=>Math.round(Number(s.share)*10000));
    if (weights.reduce((sum,n)=>sum+n,0)!==1000000) return null;
    const pieces = weights.map((weight,index)=>{
      const value = BigInt(cents)*BigInt(weight);
      return { index, cents:Number(value/1000000n), remainder:Number(value%1000000n) };
    });
    const extra = cents-totalCents(pieces);
    pieces.sort((a,b)=>b.remainder-a.remainder || a.index-b.index);
    const rank = pieces.findIndex(p=>shares[p.index].party_id===Number(owner));
    if (rank<0) continue;
    const part = pieces[rank];
    lines.push({ month, gross:cents, share:shares[part.index].share, cents:part.cents+(rank<extra ? 1 : 0) });
  }
  return lines;
}

export function ownerForecast(row, year, owner) {
  const lines = forecastLines(row,year,owner);
  return lines && totalCents(lines);
}
