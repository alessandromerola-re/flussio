import test from 'node:test';
import assert from 'node:assert/strict';
import { priceContract } from '../src/services/rentalContracts.js';

test('autonomous garage and multi-unit plans count the monthly rent once',()=>{
  const units=[{property_id:3},{property_id:4}];
  assert.equal(priceContract('total',[units[1]],'70').monthly_rent,'70.00');
  const combined=priceContract('total',units,700);
  assert.deepEqual(combined.units,units);
  assert.equal(combined.monthly_rent,'700.00');
  const lines=[{...units[0],amount:'630,01'},{...units[1],amount:'69.99'}];
  assert.equal(priceContract('components',lines).monthly_rent,'700.00');
  assert.throws(()=>priceContract('components',lines,700));
  assert.throws(()=>priceContract('total',lines,700));
  assert.throws(()=>priceContract('total',[units[0],units[0]],70));
  assert.throws(()=>priceContract('components',units));
});
