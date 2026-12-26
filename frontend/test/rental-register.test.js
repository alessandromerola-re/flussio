import test from 'node:test';
import assert from 'node:assert/strict';
import { exactUnit, locationOptions, unitGroups, unitName } from '../src/utils/rentalLocations.js';
import { monthlyPlan, registerRows, vacantUnits } from '../src/utils/rentalRegister.js';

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

test('prioritizes the exact unit number over tenant matches and counts properties, not leases', () => {
  const other = {property_id:1, unit_number:'6B'};
  const box = {property_id:2, unit_number:'019', kind:'garage'};
  const units = [other, box, box];
  for (const search of ['019', '19', '  bOx   019 ', 'Garage n. 19']) {
    const main = unitGroups(units,search,false);
    assert.equal(main.exact,1);
    assert.equal(main.other,1);
    assert.deepEqual(units.filter(main.includes),[box,box]);
    assert.deepEqual(units.filter(unitGroups(units,search,true).includes),[other]);
  }
});

test('never strips letters, parts of a plate or leading zeros from an alphanumeric code', () => {
  const box = {kind:'garage',unit_number:'021A',name:'Box Sud 021A',external_id:'IMM-000021'};
  for (const q of ['21','021','21A','Box 021','000021']) assert.equal(exactUnit(q,box),false);
  for (const q of ['021a','imm-000021','box sud 021a']) assert.equal(exactUnit(q,box),true);
  assert.equal(exactUnit('Box 021',{unit_number:'21',kind:'shop'}),false);
  assert.equal(exactUnit('Box 000',{unit_number:'0',kind:'garage'}),true);
  assert.equal(exactUnit('',{}),false);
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

test('owner filter follows historical shares instead of today’s owner',()=>{
  const units=[{name:'Box',property_id:1,shares:[{party_id:2}],ownership:[
    {month:'2025-07',shares:[{party_id:2}]},{month:'1900-01',shares:[{party_id:1}]}]}];
  const parties=[{id:1},{id:2}];
  const contracts=[{property_id:1,start_date:'2024-01-01',monthly_rent:'50'}];
  const rows=(year,owner)=>registerRows({units,parties,contracts},year,{owner},p=>String(p.id));
  assert.equal(rows(2024,'1')[0].total,60000);
  assert.equal(rows(2024,'2').length,0);
  assert.equal(rows(2025,'2')[0].total,30000);
  assert.equal(rows(2025,'1')[0].months[6],undefined);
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

test('historical cutover, whole months and independent rates and overrides across years', () => {
  const agreement = { start_date:'2022-01-21', first_due:'2024-06-01', end_date:'2028-02-02', monthly_rent:'60.05',
    deposit:'120.00', prices:[
      { kind:'rate', month:'2027-10', amount:'85.10' },
      { kind:'exception', month:'2027-04', amount:'0.00' },
      { kind:'rate', month:'2027-04', amount:'80.00' },
      { kind:'exception', month:'2027-06', amount:'12.75' },
    ] };
  assert.deepEqual(monthlyPlan(agreement,2023),Array(12).fill(undefined));
  const opening = monthlyPlan(agreement,2024);
  assert.deepEqual(opening.slice(0,5),Array(5).fill(undefined));
  assert.deepEqual(opening.slice(5),Array(7).fill(6005));
  assert.deepEqual(monthlyPlan(agreement,2027),[6005,6005,6005,0,8000,1275,8000,8000,8000,8510,8510,8510]);
  assert.deepEqual(monthlyPlan(agreement,2028).slice(0,3),[8510,8510,undefined]);
  const unit = { name:'Box',property_id:1,shares:[] };
  const registry = { units:[unit],parties:[],contracts:[{ ...agreement,property_id:1,plates:['AA123BB'] }] };
  const [row] = registerRows(registry,2024,{search:'aa123bb'},()=> '');
  assert.equal(row.total,42035);
  assert.equal(registerRows(registry,2027,{},()=> '')[0].total,76820);
});

test('vacancy uses whole tenancy months, not the first payment, and excludes ambiguous dates',()=>{
  const units=Array.from({length:8},(_,i)=>({property_id:i+1,is_active:i!==6}));
  const contracts=[
    {property_id:1,start_date:'2026-03-01',first_due:'2027-01-01'},
    {property_id:2,start_date:'2026-12-31'},
    {property_id:3,start_date:'2024-01-01',end_date:'2026-12-01'},
    {property_id:4,start_date:'2024-01-01',end_date:'2026-11-30'},
    {property_id:4,start_date:'2027-05-01'},
    {property_id:4,start_date:'2027-01-01',end_date:'2027-04-30'},
    {property_id:5,start_date:null},
    {property_id:6,start_date:'2027-01-01',end_date:'2026-01-01'},
  ];
  assert.deepEqual([...vacantUnits({units,contracts,today:'2026-12-24'})],[[4,'2027-01-01'],[8,null]]);
});
