import { keyOf, matches } from './rentalLocations.js';

export const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const monthKey = (year, month) => year + '-' + String(month).padStart(2, '0');

export function monthlyPlan(contract, year) {
  const start = contract?.start_date?.slice(0, 7);
  const end = contract?.end_date?.slice(0, 7);
  const amount = String(contract?.monthly_rent ?? '');
  const cents = /^\d{1,10}(\.\d{1,2})?$/.test(amount) ? Math.round(Number(amount) * 100) : null;
  return MONTHS.map(month => {
    const key = monthKey(year, month);
    if (!start || key < start || (end && key > end)) return undefined;
    return cents;
  });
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
  const units = registry.units.filter(u =>
    (!filters.park || keyOf(u.complex) === filters.park) &&
    (!filters.building || keyOf(u.building) === filters.building) &&
    (!filters.owner || u.shares.some(s => s.party_id === Number(filters.owner))));
  const sort = (a, b) => String(a || '').localeCompare(String(b || ''), 'it', { numeric: true, sensitivity: 'base' });
  units.sort((a, b) => sort(a.complex, b.complex) || sort(a.building, b.building) ||
    sort(a.unit_number, b.unit_number) || sort(a.name, b.name));
  return units.flatMap(unit => {
    const owners = unit.shares.map(s => partyName(parties.get(s.party_id)));
    const contracts = (byProperty.get(unit.property_id) || []).map(contract => ({
      contract, months: monthlyPlan(contract, year),
    })).filter(r => r.months.some(v => v !== undefined) || !r.contract.start_date ||
      (r.contract.end_date && r.contract.start_date > r.contract.end_date));
    const collisions = MONTHS.map((_, i) => contracts.filter(r => r.months[i] !== undefined).length > 1);
    if (!contracts.length) contracts.push({ contract: null, months: monthlyPlan(null, year) });
    return contracts.filter(({ contract }) => matches(filters.search || '', [unit.name, unit.external_id,
      unit.complex, unit.building, unit.unit_number, unit.address, unit.municipality, ...owners, contract?.tenant]))
      .map(({ contract, months }) => {
        const conflict = months.some((v, i) => v !== undefined && collisions[i]);
        const incomplete = Boolean(contract) && (conflict || months.includes(null) || !contract.start_date ||
          (contract.end_date && contract.start_date > contract.end_date));
        const total = incomplete || !contract ? null : months.reduce((sum, value) => sum + (value ?? 0), 0);
        return { unit, contract, months, total, conflict, owners };
      });
  });
}
