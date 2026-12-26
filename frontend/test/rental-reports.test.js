import test from 'node:test';
import assert from 'node:assert/strict';
import { balances } from '../src/utils/rentalBalances.js';
import { arrearsReport, periodicStatements } from '../src/utils/rentalReports.js';

const unit={property_id:1,building:'A',complex:'Parco 1',name:'Box 1',ownership:[
  {month:'2025-01',shares:[{party_id:1,share:50},{party_id:2,share:50}]},
  {month:'2026-01',shares:[{party_id:2,share:100}]},
]};
const lease={id:1,tenant_id:2,tenant:'A',start_date:'2025-11-01',first_due:'2025-11-01',monthly_rent:'60',property_id:1};
const state={units:[unit,{...unit,property_id:2,complex:'Parco 2'}],today:'2026-03-15',contracts:[
  {...lease,end_date:'2026-02-28',opening:{status:'confirmed',cutoff:'2025-12',entries:{}}},
  {...lease,id:2,start_date:'2026-02-01',first_due:'2026-02-01',monthly_rent:'230',property_id:2},
],receipts:[{contract_id:1,snapshot:{lines:[{month:'2026-01'}]}}]};
test('arrears exclude the current month, paid and unresolved months, keep historical owner scope and distinct leases',()=>{
  const report=filters=>arrearsReport(balances(state),[],filters,String);
  const all=report({});
  assert.equal(all.cents,35000);
  assert.equal(all.ended,12000);
  assert.equal(all.months,3);
  assert.deepEqual(all.rows.map(r=>r.contract.id),[1,2]);
  assert.deepEqual(report({order:'amount'}).rows.map(r=>r.contract.id),[2,1]);
  assert.equal(report({status:'active'}).cents,23000);
  assert.equal(report({park:'parco 2',building:'a',status:'ended'}).cents,0);
  assert.equal(report({owner:'1'}).cents,6000);
  assert.equal(report({owner:'2'}).cents,35000);
  assert.equal(report({building:'b'}).rows.length,0);
});

test('a current exact box with no debt never becomes a different debtor with a similar number',()=>{
  const units=[{...unit,unit_number:'01'}, {...unit,name:'Box 11',property_id:2,unit_number:'11'}];
  const positions=balances({...state,units});
  positions[0].lines=[];
  assert.equal(arrearsReport(positions,[],{search:'1'},String).cents,0);
  assert.equal(arrearsReport(positions,[],{search:'1',other:true},String).cents,23000);
});

const line=(month,gross,expense,paid=0)=>({month,share:'100',gross,expense,paid,cents:gross-expense-paid});
const receipt=(id,method='cash')=>({id,method,snapshot:{unit:'Box '+id}});
const data={
  receipts:[receipt(1),receipt(2,'bank'),{...receipt(3),carry:true},receipt(4),receipt(5)],
  owner_due:[
    {owner_id:1,receipt_id:1,cents:12000,lines:[line('2025-12',6000,0),line('2026-01',6500,500)]},
    {owner_id:1,receipt_id:2,cents:5500,lines:[line('2026-01',5500,0)]},
    {owner_id:2,receipt_id:2,cents:1000,lines:[line('2026-01',1000,0)]},
  ],
  owner_expenses_only:[{owner_id:1,receipt_id:4,lines:[line('2026-01',500,500)]}],
  outflows:[{kind:'payout',owner_id:1,cents:7000,issued_on:'2026-02-25',items:[
    {receipt_id:3,cents:4000,lines:[line('2026-01',6000,500,1500)]},
    {receipt_id:5,cents:3000,lines:[line('2025-11',3000,0)]},
  ]}],
};
test('statement uses inclusive competence, frozen payout items and prior paid amounts only once',()=>{
  const [a]=periodicStatements(data,'1','2026-01','2026-01');
  assert.deepEqual([a.rows.length,a.gross,a.expense,a.paid,a.cash,a.bank,a.cents],[4,18500,1500,5500,6000,5500,11500]);
  assert.equal(a.gross-a.expense-a.paid,a.cents);
  assert.equal(a.rows.find(r=>r.receipt.carry).lines[0].prior,1500);
  assert.equal(data.outflows[0].items[0].lines[0].cents,4000);
});
test('all owners stay separate, including paid-only periods, invalid and empty month ranges',()=>{
  assert.deepEqual(periodicStatements(data,'').map(g=>g.cents),[17500,1000]);
  assert.equal(periodicStatements(data,'1','','2025-11')[0].paid,3000);
  assert.equal(periodicStatements(data,'1','2026-03','2025-02'),null);
  assert.deepEqual(periodicStatements(data,'1','2026-02',''),[]);
});
