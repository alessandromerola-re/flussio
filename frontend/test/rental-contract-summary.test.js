import test from 'node:test';
import assert from 'node:assert/strict';
import { balances } from '../src/utils/rentalBalances.js';
import { leaseFigures } from '../src/utils/rentalContractSummary.js';

const lease={id:1,property_id:8,tenant_id:2,start_date:'2022-05-10',first_due:'2026-01-01',monthly_rent:'60.00',
  prices:[{kind:'rate',month:'2026-03',amount:'70.50'},{kind:'exception',month:'2026-04',amount:'5'}]};
const rent={contract_id:1,kind:'rent',cents:6000,snapshot:{lines:[{month:'2026-01'}]}};
const receipts=[rent,{...rent,reversed:true},{...rent,carry:true},{...rent,contract_id:9},
  {...rent,kind:'deposit',cents:12000,balance_cents:8000},{...rent,kind:'deposit',carry:true,cents:1000}];
function summary(contract,today='2026-04-25') {
  const [position]=balances({units:[{property_id:8}],contracts:[contract],receipts,today});
  return {position,figures:leaseFigures(position,receipts,today)};
}

test('actual receipts, deposits in custody and open months are independent of changes to contractual rent',()=>{
  const {figures}=summary(lease);
  assert.deepEqual(figures,{month:'2026-04',rateLabel:'currentRent',rate:500,collected:6000,
    held:9000,due:13550,overdue:13050,current:500});
  assert.equal(summary(lease,'2026-05-01').figures.rate,7050);
});
test('a paper payment, pending month and confirmed receipt do not inflate debt or create another collection',()=>{
  const opening={status:'confirmed',cutoff:'2026-04',entries:{'2026-02':{state:'paid'}}};
  const {position,figures}=summary({...lease,opening});
  assert.equal(position.pendingOpening,true);
  assert.equal(figures.due,500);
  assert.equal(figures.collected,6000);
  opening.entries['2026-03']={state:'due'};
  assert.equal(summary({...lease,opening}).position.pendingOpening,undefined);
});
test('ended and upcoming leases use the last and first managed month, unknown debt is never zero',()=>{
  const ended=summary({...lease,end_date:'2026-03-15'}).figures;
  assert.equal(ended.rateLabel,'lastManagedRate');
  assert.equal(ended.rate,7050);
  assert.equal(ended.current,0);
  const upcoming=summary({...lease,start_date:'2027-01-01',first_due:'2027-01-01'}).figures;
  assert.equal(upcoming.rateLabel,'firstManagedRate');
  assert.equal(upcoming.month,'2027-01');
  assert.equal(upcoming.due,0);
  const legacy=summary({...lease,first_due:null}).figures;
  assert.equal(legacy.due,null);
  assert.equal(legacy.rate,null);
});
