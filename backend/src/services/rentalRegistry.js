// Stateless validators shared by HTTP and any future reviewed import.
export function fail(code, status = 400, field) {
  throw Object.assign(new Error(code), { status, code, field });
}

function object(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object') fail('RENTAL_INVALID');
  return value;
}

export function identifier(value) {
  if (!['string', 'number'].includes(typeof value) || !/^[1-9]\d*$/.test(value) || Number(value) > 2147483647) {
    fail('RENTAL_INVALID');
  }
  return Number(value);
}

function text(input, field, limit = 160, required = false) {
  const value = input[field] ?? '';
  if (typeof value !== 'string' || value.includes('\0') || value.trim().length > limit || (required && !value.trim())) {
    fail('RENTAL_INVALID', 400, field);
  }
  return value.trim() || null;
}

function code(input, field, size = 24) {
  return text(input, field, size)?.toUpperCase() || null;
}

function choice(input, field, values) {
  if (!values.includes(input[field])) fail('RENTAL_INVALID', 400, field);
  return input[field];
}

export function normalizeParty(input) {
  object(input);
  const kind = choice(input, 'kind', ['person', 'company']);
  const taxId = code(input, 'tax_id', 16);
  const vat = code(input, 'vat_number', 11);
  const email = text(input, 'email', 254);
  if (taxId && !/^(?:\d{11}|[A-Z0-9]{16})$/.test(taxId)) fail('RENTAL_TAX');
  if (vat && !/^\d{11}$/.test(vat)) fail('RENTAL_VAT');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('RENTAL_EMAIL');
  return {
    kind, role: choice(input, 'role', ['owner', 'tenant', 'both']),
    first_name: kind === 'person' ? text(input, 'first_name', 100, true) : null,
    last_name: kind === 'person' ? text(input, 'last_name', 100, true) : null,
    business_name: kind === 'company' ? text(input, 'business_name', 200, true) : null,
    tax_id: taxId, vat_number: vat, phone: text(input, 'phone', 40), email,
    address: text(input, 'address', 300),
    delivery_address: text(input, 'delivery_address', 300),
    fiscal_address: text(input, 'fiscal_address', 300),
  };
}

// Four decimal places without floating point equality or implicit rounding.
export function normalizeShares(rows) {
  if (!Array.isArray(rows)) fail('RENTAL_SHARES');
  const seen = new Set();
  let total = 0;
  const shares = rows.map(row => {
    const party_id = identifier(object(row).party_id);
    if (seen.has(party_id)) fail('RENTAL_REPEAT_OWNER');
    seen.add(party_id);
    if (!['number', 'string'].includes(typeof row.share)) fail('RENTAL_SHARES');
    const share = String(row.share).trim().replace(',', '.');
    if (!/^\d{1,3}(\.\d{1,4})?$/.test(share)) fail('RENTAL_SHARES');
    const [integer, decimals = ''] = share.split('.');
    const scaled = Number(integer) * 10000 + Number(decimals.padEnd(4, '0'));
    if (!scaled || scaled > 1000000) fail('RENTAL_SHARES');
    total += scaled;
    return { party_id, share };
  });
  if (shares.length && total !== 1000000) fail('RENTAL_SHARES');
  return shares;
}

export function normalizeUnit(input) {
  object(input);
  const raw = input.cadastral_income;
  if (raw != null && typeof raw !== 'string' && typeof raw !== 'number') fail('RENTAL_INCOME');
  const income = String(raw ?? '').trim().replace(',', '.');
  if (income && !/^\d{1,10}(\.\d{1,2})?$/.test(income)) fail('RENTAL_INCOME');
  const cadastralCode = code(input, 'cadastral_code');
  if (cadastralCode && !/^[A-Z]\d{3}$/.test(cadastralCode)) fail('RENTAL_CODE');
  const cadastralId = field => code(input, field)?.replace(/^0+(?=\d+$)/, '') ?? null;
  const unit = {
    kind: choice(input, 'kind', ['garage', 'parking', 'shop', 'apartment', 'storage', 'villa', 'office', 'land', 'other']),
    complex: text(input, 'complex'), building: text(input, 'building', 80),
    lane: text(input,'lane',80),
    parent_property_id: input.parent_property_id ? identifier(input.parent_property_id) : null,
    linked_from: input.parent_property_id ? text(input,'linked_from',10,true) : null,
    unit_number: text(input, 'unit_number', 40), municipality: text(input, 'municipality'),
    cadastral_code: cadastralCode, section: code(input, 'section'),
    sheet: cadastralId('sheet'), parcel: cadastralId('parcel'), subunit: cadastralId('subunit'),
    category: code(input, 'category'), cadastral_income: income || null,
  };
  return { unit, shares: normalizeShares(input.shares) };
}

export function newProperty(input) {
  return { name: text(input, 'name', 200, true), address: text(input, 'address', 300) };
}
