export const clean = input => String(input ?? '').trim().replace(/\s+/g, ' ');
export const keyOf = value => clean(value).toLocaleLowerCase('it-IT');

export function uniqueNames(values) {
  const result = new Map();
  for (const value of values) {
    const key = keyOf(value);
    if (key && !result.has(key)) result.set(key, clean(value));
  }
  return [...result.values()].sort((a, b) => a.localeCompare(b, 'it', { numeric: true }));
}

export function unitName(values, label) {
  const building = clean(values.building);
  const number = clean(values.unit_number);
  if (!building && !number && !clean(values.lane)) return '';
  return [label(values.kind), building, clean(values.lane), number && 'n. ' + number].filter(Boolean).join(' ');
}

// Suggestions are reconstructed from the current company's saved rental units.
// A building code by itself is not a unique identifier across different parks.
export function locationOptions(units, draft) {
  const samePark = units.filter(u => keyOf(u.complex) === keyOf(draft.complex));
  const sameBuilding = samePark.filter(u => keyOf(u.building) === keyOf(draft.building));
  const source = clean(draft.building) ? sameBuilding : clean(draft.complex) ? samePark : [];
  return {
    complex: uniqueNames(units.map(u => u.complex)),
    building: uniqueNames(samePark.map(u => u.building)),
    address: uniqueNames(source.map(u => u.address)),
  };
}

export function matches(search, fields) {
  const values = fields.filter(Boolean).join(' ').toLowerCase();
  return search.toLowerCase().trim().split(/\s+/).every(word => values.includes(word));
}

// Only numeric unit identifiers have insignificant leading zeroes. A plate,
// cadastral reference, tenant name or building containing "021" is not box 21.
export function exactUnit(search, unit) {
  const key = keyOf(search);
  if (!key) return false;
  const number = keyOf(unit.unit_number);
  if ([number, keyOf(unit.external_id), keyOf(unit.name)].includes(key)) return true;
  const match = /^(?:(box|garage)\s+(?:n\.?\s*)?)?(\d+)$/.exec(key);
  if (!match || (match[1] && unit.kind !== 'garage')) return false;
  return number.replace(/^0+(?=\d)/, '') === match[2].replace(/^0+(?=\d)/, '');
}

export function matchesUnit(search, unit, fields) {
  return exactUnit(search, unit) || matches(search, [unit.name, unit.external_id, unit.complex,
    unit.building, unit.lane, unit.unit_number, unit.address, unit.municipality, ...fields]);
}

// Count properties once even if the register contains several leases or years.
export function unitGroups(units, search, showOther) {
  const exact = new Set();
  const other = new Set();
  for (const unit of units) {
    (exactUnit(search, unit) ? exact : other).add(unit.property_id);
  }
  const secondary = Boolean(exact.size && other.size && showOther);
  const selected = !exact.size || secondary ? other : exact;
  return { exact: exact.size, other: other.size, secondary, includes: unit => selected.has(unit.property_id) };
}
