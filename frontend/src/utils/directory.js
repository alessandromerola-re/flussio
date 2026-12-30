export const partyName = p => p.kind === 'company' ? p.business_name : [p.last_name, p.first_name].join(' ');
export const unitLocation = u => [u.complex, u.building, u.lane, u.unit_number].filter(Boolean).join(' · ');

// Index once for both entry points. Never pair people by display name.
export function directoryIndex({ parties = [], units = [], contracts = [] } = {}) {
  const people = new Map(parties.map(p => [p.id, p]));
  const contacts = new Map(parties.filter(p => p.contact_id).map(p => [p.contact_id, p]));
  const properties = new Map(units.map(u => [u.property_id, u]));
  const leases = new Map();
  const plates = new Map();
  for (const c of contracts) {
    if (!leases.has(c.property_id)) leases.set(c.property_id, []);
    leases.get(c.property_id).push(c);
    if (!plates.has(c.tenant_id)) plates.set(c.tenant_id, []);
    plates.get(c.tenant_id).push(...(c.plates || []));
  }
  return {
    contacts, properties,
    owners: unit => (unit.shares || []).map(s => ({
      ...s, name: people.has(s.party_id) ? partyName(people.get(s.party_id)) : '—',
    })),
    leases: unit => leases.get(unit.property_id) || [],
    plates: person => plates.get(person.id) || [],
  };
}

export function enrichRegistry(tab, items, index) {
  if (tab === 'contacts') return items.map(c => {
    const party = index.contacts.get(c.id);
    if (!party || party.id !== c.rental_party_id) return c;
    return { ...c, party, directorySearch: [partyName(party), ...index.plates(party)] };
  });
  if (tab === 'properties') return items.map(p => {
    const unit = p.in_rentals && index.properties.get(p.id);
    if (!unit) return p;
    return { ...p, unit, directorySearch: [unitLocation(unit), ...index.owners(unit).map(s => s.name),
      ...index.leases(unit).flatMap(c => [c.tenant, ...(c.plates || [])])] };
  });
  return items;
}
