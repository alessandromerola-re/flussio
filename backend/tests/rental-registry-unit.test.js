import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeParty, normalizeShares, normalizeUnit, identifier } from '../src/services/rentalRegistry.js';

test('person and company have distinct fields and normalized fiscal references', () => {
  const person = normalizeParty({ kind: 'person', role: 'both', first_name: ' Ada ', last_name: 'De Luca',
    tax_id: 'aaaaaa00a00a000a', business_name: 'ignored' });
  assert.equal(person.first_name, 'Ada');
  assert.equal(person.last_name, 'De Luca');
  assert.equal(person.business_name, null);
  assert.equal(person.tax_id, 'AAAAAA00A00A000A');
  assert.equal(normalizeParty({ kind: 'company', role: 'tenant', business_name: 'Test' }).first_name, null);
  for (const bad of [{ first_name: '' }, { role: 'admin' }, { email: 'mail' }, { tax_id: 'bad' },
    { last_name: ['test'] }, { vat_number: '123' }, { kind: 'company' }]) {
    assert.throws(() => normalizeParty({ ...person, ...bad }));
  }
});

test('accept empty, exact 100% and fractional co-ownership only, without rounding', () => {
  const rows = values => values.map((share, i) => ({ party_id: i + 1, share }));
  assert.deepEqual(normalizeShares([]), []);
  assert.equal(normalizeShares(rows(['33,3333', '33.3333', '33.3334']))[0].share, '33.3333');
  assert.equal(normalizeShares(rows([100]))[0].share, '100');
  for (const values of [[50, 49.99], [50, 50.0001], [0, 100], [-1, 101], ['99.99999'], ['1e2'], [[100]]]) {
    assert.throws(() => normalizeShares(rows(values)), { code: 'RENTAL_SHARES' });
  }
  assert.throws(() => normalizeShares(Array(2).fill({ party_id: 1, share: 50 })), { code: 'RENTAL_REPEAT_OWNER' });
  for (const invalid of [-1, [1], 0, '1.2', 2147483648, true]) assert.throws(() => identifier(invalid));
});

test('unit checks code, precise income and full replacement of ownership', () => {
  const raw = { kind: 'garage', cadastral_code: ' a123 ', sheet: '008', parcel: '06a', cadastral_income: '52,07', shares: [] };
  const { unit } = normalizeUnit(raw);
  assert.equal(unit.cadastral_code, 'A123');
  assert.equal(unit.sheet, '8');
  assert.equal(unit.parcel, '06A');
  assert.equal(unit.cadastral_income, '52.07');
  for (const bad of [{ shares: null }, { cadastral_income: -1 }, { cadastral_code: 'X1' }, { kind: 'unknown' }]) {
    assert.throws(() => normalizeUnit({ ...raw, ...bad }));
  }
});
