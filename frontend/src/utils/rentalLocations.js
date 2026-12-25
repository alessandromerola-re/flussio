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
  if (!building && !number) return '';
  return [label(values.kind), building, number && 'n. ' + number].filter(Boolean).join(' ');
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

// Preserve every result and its original order inside each priority group.
export function prioritizeUnits(items, search, unitOf = item => item) {
  const key = keyOf(search);
  if (!key) return items;
  const rank = item => {
    const unit = unitOf(item);
    return [unit.unit_number, unit.external_id, unit.name].some(v=>keyOf(v)===key) ? 0 : 1;
  };
  return items.sort((a,b)=>rank(a)-rank(b));
}
