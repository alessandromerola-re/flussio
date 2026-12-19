import test from 'node:test';
import assert from 'node:assert/strict';
import { locationOptions, unitName } from '../src/utils/rentalLocations.js';
import { monthlyPlan, registerRows } from '../src/utils/rentalRegister.js';

test('location choices are local, normalized and never take an ambiguous address from a different park', () => {
  const units = [
    { complex: 'Parco Uno', building: 'A2', address: 'Via Alfa' },
    { complex: ' parco   uno ', building: 'a2', address: 'Via Beta' },
    { complex: 'Parco Due', building: 'A2', address: 'Via Gamma' },
  ];
  const choices = locationOptions(units, { complex: 'Parco Uno', building: 'A2' });
  assert.equal(choices.complex.length, 2);
  assert.deepEqual(choices.building, ['A2']);
  assert.deepEqual(choices.address, ['Via Alfa', 'Via Beta']);
  assert.deepEqual(locationOptions(units, {}).address, []);
  assert.equal(unitName({ kind: 'Box', building: ' A/4 ', unit_number: '11' }, key => key), 'Box A/4 n. 11');
});

test('whole months, no rounding drift, open terms and unknown amounts', () => {
  const contract = { start_date: '2024-06-20', end_date: '2024-08-03', monthly_rent: '60.05' };
  const months = monthlyPlan(contract, 2024);
  assert.equal(months[4], undefined);
  assert.deepEqual(months.slice(5, 8), [6005, 6005, 6005]);
  assert.equal(months[8], undefined);
  assert.equal(monthlyPlan({ ...contract, monthly_rent: null }, 2024)[5], null);
  assert.ok(monthlyPlan({ ...contract, end_date: null }, 2027).every(m => m === 6005));
});

test('conflicts stay excluded even if search hides the other tenant', () => {
  const unit = { name: 'Box 2', property_id: 4, building: 'A4', complex: 'Centro', shares: [{ party_id: 5 }] };
  const contract = { start_date: '2027-01-01', property_id: 4, monthly_rent: '63.72' };
  const data = { units: [unit], parties: [{ id: 5 }], contracts: [
    { ...contract, tenant: 'Ada' }, { ...contract, tenant: 'Luca', start_date: '2027-12-01' },
  ] };
  const rows = registerRows(data, 2027, { owner: '5', search: 'Ada', park: 'centro' }, () => 'Owner');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].conflict, true);
  assert.equal(rows[0].total, null);
  assert.equal(registerRows(data, 2027, { owner: '6' }, () => 'Owner').length, 0);
});
