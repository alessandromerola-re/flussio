import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileRentals, managerTasks } from '../src/utils/rentalReconciliation.js';
import { balances } from '../src/utils/rentalBalances.js';

const receipt=(id,cents,extra={})=>({id,code:'R-'+id,method:'cash',account_id:1,kind:'rent',
  cents,balance_cents:cents,operator_id:2,movement_id:id,snapshot:{account:'Cash',lines:[]},...extra});
const out=(kind,id,items,account_id=1)=>({kind,id,code:'U-'+id,movement_id:id,account_id,
  cents:items.reduce((sum,[,amount])=>sum+amount,0),items:items.map(([receipt_id,cents])=>({receipt_id,cents}))});
function state(receipts,outflows=[],extra={}) {
  const rental_postings=[...receipts,...outflows].filter(x=>x.movement_id).map(doc=>({
    code:doc.code,id:doc.movement_id,type:doc.items?'expense':'income',cents:doc.cents,
    entries:[{method:doc.account_id===1?'cash':'bank',account_id:doc.account_id,
      cents:doc.cents,direction:doc.items?'out':'in'}],
  }));
  return {receipts,outflows,rental_postings,...extra};
}

test('reconciles the 9809 case including returned deposits, costs, multi-source payout and reversal',()=>{
  const funds=[
    receipt(1,12000,{kind:'deposit',balance_cents:0}),
    receipt(2,12000,{balance_cents:0}),
    receipt(3,6000,{balance_cents:0}),
    receipt(4,6000,{balance_cents:5500}),
    receipt(5,6000,{account_id:2,method:'bank'}),
    receipt(6,12000),receipt(7,6000),receipt(8,6000),receipt(9,12000),
    receipt(10,14000,{balance_cents:0,reversed:true}),
  ];
  const entries=[
    out('refund',11,[[1,4500]]),out('refund',12,[[1,7500]]),
    out('expense',13,[[2,1000]]),out('expense',14,[[3,6000]]),out('expense',15,[[4,500]]),
    out('payout',16,[[2,3300]]),out('payout',17,[[2,7700]]),out('reverse',18,[[10,14000]]),
  ];
  const report=reconcileRentals(state(funds,entries));
  assert.equal(report.ok,true);
  assert.deepEqual(report.totals,{expected:47500,custody:47500,journal:47500,gap:0,custodyGap:0});
  assert.equal(report.cash.custody,41500);
  assert.equal(report.bank.custody,6000);
  assert.equal(report.rows.filter(r=>r.kind==='reverse').length,1);
});

test('includes only net opening funds once, with and without a linked movement, and no new money at handover',()=>{
  const funds=[receipt(1,4500,{carry:true,code:'SI-1',balance_cents:3300}),
    receipt(2,10000,{carry:true,code:'SI-2',movement_id:null,kind:'deposit',pending:true,handover_id:9}),
    receipt(3,1000,{balance_cents:0})];
  const data=state(funds,[out('payout',4,[[1,1200],[3,1000]])],{
    opening_funds:funds.slice(0,2),
    carryovers:[{id:1,details:{mode:'movement'}},{id:2,details:{mode:'balance'}},
      {id:5,cents:10000,status:'draft'},{id:6,cents:20000,status:'cancelled'}],
    handovers:[{id:9,status:'pending',receipt_ids:[2],cents:10000}],
  });
  const result=reconcileRentals(data);
  assert.equal(result.ok,true);
  assert.equal(result.cash.journal,13300);
  assert.equal(result.accounts[0].posted,3300);
  assert.equal(result.accounts[0].included,10000);
  assert.deepEqual(result.rows.map(r=>r.kind),['linked','included','rents','payout']);
  data.handovers[0].cents--;
  assert.equal(reconcileRentals(data).issues[0].reason,'checkBatch');
});

test('a cent on the wrong account is visible even if the global balance matches',()=>{
  const data=state([receipt(1,100),receipt(2,100,{method:'bank',account_id:2})]);
  data.rental_postings[0].entries[0].cents++;
  data.rental_postings[1].entries[0].cents--;
  const report=reconcileRentals(data);
  assert.equal(report.ok,false);
  assert.equal(report.totals.journal,report.totals.expected);
  assert.equal(report.totals.gap,2);
  assert.equal(report.cash.gap,1);
  assert.equal(report.bank.gap,1);
  assert.equal(report.issues.length,2);
});

test('detects missing, orphaned and incorrectly linked postings, never reports a match without a ledger',()=>{
  const data=state([receipt(1,1200),receipt(2,600)]);
  data.rental_postings[0].code='OTHER';
  data.rental_postings[1].id=77;
  const report=reconcileRentals(data);
  assert.equal(report.ok,false);
  assert.equal(report.issues.length,3);
  assert.equal(report.totals.gap,0);
  const old=reconcileRentals({receipts:[]});
  assert.equal(old.ok,false);
  assert.equal(old.totals.gap,null);
  assert.equal(reconcileRentals(state([])).ok,true);
});

test('distinguishes ledger, custody and outflow item discrepancies',()=>{
  const data=state([receipt(1,1000,{balance_cents:601})],[out('expense',2,[[1,400]])]);
  data.outflows[0].items[0].cents=200;
  const report=reconcileRentals(data);
  assert.deepEqual(report.issues.map(i=>i.reason),['checkItems','checkResidue']);
  assert.equal(report.totals.custodyGap,1);
  assert.equal(report.totals.gap,0);
  assert.equal(report.ok,false);
});

test('company date drives expiry, ownership, opening history, ended arrears and anomalies across years',()=>{
  const today='2026-12-26';
  const contracts=['2027-01-25','2027-01-26','2026-11-30','2026-12-26',null,null,null].map((end_date,i)=>({
    id:i+1,property_id:i+1,tenant_id:3,start_date:'2026-10-01',first_due:'2026-10-01',end_date,monthly_rent:'60',prices:[],
  }));
  contracts[2].opening={status:'confirmed',cutoff:'2026-11',entries:{'2026-10':{state:'paid',cents:6000}}};
  contracts[4].opening={status:'confirmed',cutoff:'2026-12',entries:{'2026-10':{state:'review',cents:6000}}};
  contracts[5].opening={status:'draft',cutoff:'2026-12',entries:{}};
  contracts[6].tenant_id=null;
  const units=contracts.map(c=>({property_id:c.property_id,shares:[{share:'100'}]}));
  units[0].ownership=[{month:'2027-01',shares:units[0].shares}];
  const registry={today,contracts,units,carryovers:[{id:8,status:'draft'},{id:9,status:'cancelled'}],
    receipts:[receipt(1,6000,{contract_id:5,snapshot:{lines:[{month:'2026-11',cents:6000}]}})]};
  const tasks=managerTasks(registry,balances(registry));
  assert.deepEqual(tasks.expiring.map(p=>p.contract.id),[4,1]);
  assert.deepEqual(tasks.incomplete,[units[0]]);
  assert.deepEqual(tasks.ended.map(p=>p.cents),[6000]);
  assert.deepEqual(tasks.history.map(p=>p.contract?.id || p.carry.id),[5,6,8]);
  assert.deepEqual(tasks.history[0].lines.map(l=>l.month),['2026-10']);
  assert.equal(tasks.anomalies[0].reason,'legacyContract');
});
