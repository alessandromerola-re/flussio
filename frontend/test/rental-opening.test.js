import test from 'node:test';
import assert from 'node:assert/strict';
import { balances } from '../src/utils/rentalBalances.js';
import { oldestDue, receiptIndex, totalCents, yearOptions } from '../src/utils/rentalReceipts.js';
import { paymentRange } from '../src/utils/rentalReview.js';
import { openingPlan, openingMark, openingChanges } from '../src/utils/rentalOpening.js';

const c={id:1,property_id:5,tenant_id:2,start_date:'2022-01-03',first_due:'2024-06-01',monthly_rent:'60.00'};
const registry={today:'2027-01-01',units:[{property_id:5}]};
const entry=state=>({state,cents:6000,source:'Quaderno'});
const opening={cutoff:'2027-01',status:'confirmed',entries:{}};
const index=receiptIndex();
const lines=contract=>balances({...registry,contracts:[contract]})[0].lines;

test('31 months reconcile across calendar years, excluding paper, advances and unverified months',()=>{
  const past=openingPlan(c,opening.cutoff,index,{});
  assert.equal(past.length,31);
  assert.equal(totalCents(past),186000);
  const entries=Object.fromEntries(past.map(r=>[r.month,entry('paid')]));
  entries['2024-06']=entries['2026-10']=entry('due');
  entries['2026-12']=entry('review');
  entries['2027-01']=entry('paid');
  const contract={...c,opening:{...opening,entries}};
  const plan=openingPlan(contract,opening.cutoff,index,entries);
  assert.equal(totalCents(plan.filter(r=>r.kind==='openingPaid')),168000);
  assert.equal(totalCents(plan.filter(r=>r.kind==='openingAdvance')),6000);
  assert.equal(totalCents(plan.filter(r=>r.kind==='toCheck')),6000);
  assert.deepEqual(lines(contract).map(l=>l.month),['2024-06','2026-10']);
  const oldest=oldestDue(contract,registry.today,index);
  assert.equal(oldest.month,'2024-06');
  const range=paymentRange(contract,index,oldest,[{month:'2026-10',cents:6000}]);
  assert.deepEqual(range.range.map(l=>l.month),['2024-06','2026-10']);
  const receipt={contract_id:1,snapshot:{lines:[oldest]}};
  assert.equal(oldestDue(contract,registry.today,receiptIndex([receipt])).month,'2026-10');
  assert.equal(oldestDue(contract,registry.today,receiptIndex([{...receipt,reversed:true}])).month,'2024-06');
  assert.equal(yearOptions(contract,2027,index)[0].available,false);
  assert.equal(yearOptions(contract,2027,index)[1].available,true);
  assert.equal(openingChanges(entries,{...entries,'2026-12':entry('paid')}).length,1);
});

test('blank cells and draft debt stay on hold, including a future advance',()=>{
  const draft={...c,opening:{...opening,status:'draft',entries:{'2024-06':entry('due'),'2027-01':entry('paid')}}};
  assert.deepEqual(lines(draft),[]);
  assert.equal(oldestDue(draft,registry.today,index),null);
  assert.equal(openingMark({...c,opening},'2026-05'),'toCheck');
  assert.equal(openingMark({...c,opening:{...opening,status:'cancelled'}},'2026-05'),null);
  assert.equal(openingMark(c,'2026-05'),null);
});

test('effective rates, overrides, free months and terminated contracts use the existing schedule',()=>{
  const contract={...c,end_date:'2026-02-15',prices:[
    {month:'2025-04',kind:'rate',amount:80},{month:'2025-05',kind:'exception',amount:40}]};
  const rows=openingPlan(contract,opening.cutoff,index,{});
  assert.deepEqual([2024,2025,2026,2027].map(year=>totalCents(rows.filter(l=>l.month.startsWith(year)))),[42000,86000,16000,0]);
  contract.prices.push({month:'2025-07',kind:'exception',amount:0});
  assert.equal(openingPlan(contract,opening.cutoff,index,{}).some(r=>r.month==='2025-07'),false);
});
