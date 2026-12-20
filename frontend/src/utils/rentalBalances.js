import { matches, keyOf } from './rentalLocations.js';
import { monthKey, monthlyPlan, sharesAt } from './rentalRegister.js';
import { receiptIndex } from './rentalReceipts.js';

// Work in competence months, up to the company's local date. Build the
// occupancy map before searching, so a filter cannot hide an overlap.
export function balances(registry) {
  const cutoff = registry.today?.slice(0,7);
  const paid = receiptIndex(registry.receipts);
  const units = new Map(registry.units.map(u => [u.property_id,u]));
  const occupancy = new Map();
  const positions = [];
  for (const contract of registry.contracts || []) {
    const unit = units.get(contract.property_id);
    if (!unit) continue;
    const start = (contract.first_due || contract.start_date)?.slice(0,7);
    const end = contract.end_date?.slice(0,7);
    const ended = !!end && end < cutoff;
    const invalid = !start || !contract.start_date || start < contract.start_date.slice(0,7) ||
      (end && (end < start || contract.end_date < contract.start_date));
    const review = Boolean(invalid || !contract.first_due || !contract.tenant_id);
    const position = { contract, unit, ended, review, lines: [] };
    positions.push(position);
    if (!cutoff || invalid || start > cutoff) continue;
    const until = end && end < cutoff ? end : cutoff;
    for (let year=Number(start.slice(0,4)); year<=Number(until.slice(0,4)); year++) {
      monthlyPlan(contract,year).forEach((cents,i) => {
        const month = monthKey(year,i+1);
        if (month>until || cents===undefined) return;
        const key = contract.property_id + '/' + month;
        const other = occupancy.get(key);
        if (other) other.review = position.review = true;
        occupancy.set(key,position);
        if (cents===null) position.review = true;
        if (cents>0 && !paid.has(contract.id+'/'+month)) {
          position.lines.push({ month, cents, current:month===cutoff });
        }
      });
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
    const shares = u.ownership?.length ? u.ownership.flatMap(p=>p.shares) : u.shares;
    if (owner && !shares.some(s=>s.party_id===Number(owner))) return [];
    if (!matches(search || '',[u.name,u.address,u.external_id,u.complex,u.building,u.unit_number,u.municipality,
      c.tenant,...(c.plates||[]),...shares.map(s=>byId.get(s.party_id))])) return [];
    const lines = owner ? position.lines.filter(l=>sharesAt(u,l.month).some(s=>s.party_id===Number(owner))) : position.lines;
    return [{ ...position, lines }];
  });
}

export function groupBalances(positions, select) {
  return positions.flatMap(p => {
    const lines = p.lines.filter(select);
    return lines.length ? [{...p,lines}] : [];
  }).sort((a,b)=>a.lines[0].month.localeCompare(b.lines[0].month));
}

// Match the server's largest-remainder allocation, independently per month.
// Return null when there is no reliable forecast for the selected owner.
export function ownerForecast(row, year, owner) {
  if (row.total == null) return null;
  let amount = 0;
  for (const [i,cents] of row.months.entries()) {
    if (!cents) continue;
    const shares = sharesAt(row.unit,monthKey(year,i+1));
    const weights = shares.map(s=>Math.round(Number(s.share)*10000));
    if (weights.reduce((sum,n)=>sum+n,0)!==1000000) return null;
    const pieces = weights.map((weight,index)=>{
      const value = BigInt(cents)*BigInt(weight);
      return { index, cents:Number(value/1000000n), remainder:Number(value%1000000n) };
    });
    let extra = cents-pieces.reduce((total,x)=>total+x.cents,0);
    pieces.sort((a,b)=>b.remainder-a.remainder || a.index-b.index);
    for (const part of pieces) {
      if (shares[part.index].party_id===Number(owner)) amount += part.cents + (extra>0 ? 1 : 0);
      extra--;
    }
  }
  return amount;
}
