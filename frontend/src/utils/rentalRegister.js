import { keyOf, matches } from './rentalLocations.js';

export const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
export const monthKey = (year, month) => year + '-' + String(month).padStart(2, '0');

export function sharesAt(unit,month) {
  if (!unit.ownership?.length) return unit.shares || [];
  let latest;
  for (const p of unit.ownership) {
    if (p.month<=month && (!latest || latest.month<p.month)) latest=p;
  }
  return latest?.shares || [];
}

export function monthlyPlan(contract, year) {
  const start = (contract?.first_due || contract?.start_date)?.slice(0, 7);
  const end = contract?.end_date?.slice(0, 7);
  return MONTHS.map(month => {
    const key = monthKey(year, month);
    if (!start || key < start || (end && key > end)) return undefined;
    return rentAt(contract, key);
  });
}

// Amounts in integer cents. A special month never changes the next baseline.
export function rentAt(contract, month, includeException = true) {
  let rate;
  let special;
  for (const p of contract.prices || []) {
    if (p.kind === 'exception' && month === p.month) special = p;
    if (p.kind === 'rate' && p.month <= month && (!rate || p.month > rate.month)) rate = p;
  }
  const value = (includeException && special ? special.amount : rate?.amount) ?? contract.monthly_rent;
  const amount = String(value ?? '');
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount)) return null;
  const [whole, fraction = ''] = amount.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

// Keep distinct rows when the tenant changes. Unknown amounts and overlaps
// are identified for review, never interpreted as an unpaid balance.
export function registerRows(registry, year, filters, partyName) {
  const byProperty = new Map();
  for (const contract of registry.contracts || []) {
    const rows = byProperty.get(contract.property_id) || [];
    rows.push(contract);
    byProperty.set(contract.property_id, rows);
  }
  const parties = new Map(registry.parties.map(p => [p.id, p]));
  const includesOwner = (u,i) => sharesAt(u,monthKey(year,i+1)).some(s=>s.party_id===Number(filters.owner));
  const units = registry.units.filter(u =>
    (!filters.park || keyOf(u.complex) === filters.park) &&
    (!filters.building || keyOf(u.building) === filters.building) &&
    (!filters.owner || MONTHS.some((_,i)=>includesOwner(u,i))));
  const sort = (a, b) => String(a || '').localeCompare(String(b || ''), 'it', { numeric: true, sensitivity: 'base' });
  units.sort((a, b) => sort(a.complex, b.complex) || sort(a.building, b.building) ||
    sort(a.unit_number, b.unit_number) || sort(a.name, b.name));
  return units.flatMap(unit => {
    const ownerIds = new Set(MONTHS.flatMap(m=>sharesAt(unit,monthKey(year,m)).map(s=>s.party_id)));
    const owners = [...ownerIds].filter(id=>parties.has(id)).map(id=>partyName(parties.get(id)));
    const contracts = (byProperty.get(unit.property_id) || []).map(contract => ({
      contract, months: monthlyPlan(contract, year),
    })).filter(r => r.months.some(v => v !== undefined) || !r.contract.start_date ||
      (r.contract.first_due && r.contract.start_date.slice(0,4) <= String(year) && r.contract.first_due.slice(0,4) > String(year)) ||
      (r.contract.end_date && r.contract.start_date > r.contract.end_date));
    const collisions = MONTHS.map((_, i) => contracts.filter(r => r.months[i] !== undefined).length > 1);
    if (!contracts.length) contracts.push({ contract: null, months: monthlyPlan(null, year) });
    return contracts.filter(({ contract }) => matches(filters.search || '', [unit.name, unit.external_id,
      unit.complex, unit.building, unit.unit_number, unit.address, unit.municipality, ...owners, contract?.tenant, ...(contract?.plates || [])]))
      .map(({ contract, months }) => {
        if (filters.owner) months = months.map((v,i)=>includesOwner(unit,i) ? v : undefined);
        const conflict = months.some((v, i) => v !== undefined && collisions[i]);
        const incomplete = Boolean(contract) && (conflict || months.includes(null) || !contract.start_date ||
          (contract.end_date && contract.start_date > contract.end_date));
        const total = incomplete || !contract ? null : months.reduce((sum, value) => sum + (value ?? 0), 0);
        return { unit, contract, months, total, conflict, owners };
      }).filter(row=>!filters.owner || !row.contract || row.months.some(v=>v!==undefined) || row.total===null);
  });
}

// A tenancy reserves the whole month, independently of billing and arrears.
// Only known vacancies are returned. The value is the next start, if any.
export function vacantUnits({ units, contracts = [], today }) {
  const month = today?.slice(0,7);
  const vacant = new Map();
  if (!month) return vacant;
  for (const unit of units) if (unit.is_active !== false) vacant.set(unit.property_id, null);
  for (const {property_id:id, start_date:start, end_date:end} of contracts) {
    if (!vacant.has(id)) continue;
    if (!start || (end && end < start)) vacant.delete(id);
    else if (start.slice(0,7) > month) {
      if (!vacant.get(id) || start < vacant.get(id)) vacant.set(id, start);
    } else if (!end || end.slice(0,7) >= month) vacant.delete(id);
  }
  return vacant;
}
