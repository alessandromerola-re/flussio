import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { balances, filterPositions, groupBalances, ownerForecast, registerMatches } from '../src/utils/rentalBalances.js';
import { oldestDue, receiptIndex, totalCents, yearOptions } from '../src/utils/rentalReceipts.js';
import { registerRows } from '../src/utils/rentalRegister.js';
import { cashHistory, cashTotals, inWindow, issueWindow, latestReceipt, ownerStatement, paymentRange, receiptTotals, searchReceipts } from '../src/utils/rentalReview.js';
import { countCash } from '../src/utils/rentalCashCount.js';

const a = { id:1, property_id:10, tenant_id:3, start_date:'2022-05-01', first_due:'2024-06-01',
  end_date:'2026-02-28', plates:['AA123BB'], monthly_rent:'60', prices:[
    {kind:'rate', month:'2025-04', amount:'80'}, {kind:'exception', month:'2025-05', amount:'40'},
  ] };
const b = { ...a, id:2, property_id:11, end_date:'2024-08-31', plates:['XX111YY'], prices:[] };
const owners = [{party_id:4,share:'40.0000'},{party_id:5,share:'60.0000'}];
const units = [{property_id:10,complex:'Nord',building:'A',shares:[]},
  {property_id:11,complex:'Sud',building:'B',shares:owners,ownership:[
    {month:'1900-01',shares:[{party_id:4,share:100}]},{month:'2024-07',shares:owners},
  ]}];
const receipt = (id,contract_id,months) => ({ id,contract_id,code:'R-'+id,method:'cash',operator_id:7,
  movement_id:200+id,issued_on:'2024-08-05',cents:6000*months.length,
  snapshot:{lines:months.map(month=>({month,cents:6000}))} });
const receipts = [receipt(1,1,['2024-06','2024-07','2024-08','2024-09']),receipt(2,2,['2024-06','2024-07']),
  {...receipt(3,2,['2024-08']),reversed:true}];
const registry = { today:'2026-12-19', contracts:[a,b], parties:[{id:4},{id:5}], units, receipts };

test('issue dates use company days and inclusive periods across New Year, leap days and DST',()=>{
  const yesterday=day=>issueWindow(day,{period:'yesterday'}).start;
  assert.equal(yesterday('2027-01-01'),'2026-12-31');
  assert.equal(yesterday('2024-03-01'),'2024-02-29');
  assert.equal(yesterday('2026-03-30'),'2026-03-29');
  assert.equal(yesterday('2026-10-26'),'2026-10-25');
  assert.equal(inWindow('2026-12-19',issueWindow(null,{period:'today'})),false);
  const range=(from,to)=>issueWindow(null,{period:'period',from,to});
  const days=['2026-12-18','2026-12-19','2026-12-20','2026-12-21'];
  assert.deepEqual(days.filter(d=>inWindow(d,range(days[1],days[2]))),days.slice(1,3));
  assert.equal(inWindow(days[1],range(days[2],days[1])),false);
  assert.equal(inWindow(days[1],range('',days[1])),false);
});

test('latest receipt is selected by issue day then id, ignoring voids and opening funds',()=>{
  const base=receipts[0];
  const skip=[{...base,id:99,reversed:true},{...base,id:101,carry:true}];
  assert.equal(latestReceipt(skip),null);
  const later={...base,id:12};
  assert.equal(latestReceipt([...skip,base,later,{...base,id:70,issued_on:'2024-07-31'}]),later);
});

test('cash counts distinguish blank, zero, invalid inputs and exact euro cents',()=>{
  assert.deepEqual(countCash({500:''}),{invalid:false,total:null});
  assert.deepEqual(countCash({500:'0'}),{invalid:false,total:0});
  assert.equal(countCash({50000:'1',5000:'2',200:'1',50:'3',10:'2',5:'1',2:'3',1:'2'}).total,60383);
  for (const bad of ['-1','1,2','1.5','1e2','10000000',' ']) {
    assert.deepEqual(countCash({100:'1',1:bad}),{invalid:true,total:null});
  }
});

test('opening review follows visible months, ownership and effective receipts',()=>{
  const match=(status,receipts=[],owner='')=>{
    const opening={status,cutoff:'2024-09',entries:{'2024-07':{state:'paid'},'2024-08':{state:'due'}}};
    const state={...registry,contracts:[{...b,opening}],receipts};
    return registerMatches(state,balances(state),2024,{balanceFilter:'unitsReview',owner},p=>String(p.id)).rows.length;
  };
  const june=receipt(7,2,['2024-06']);
  assert.equal(match('confirmed'),1);
  assert.equal(match('confirmed',[],'5'),0);
  assert.equal(match('confirmed',[june]),0);
  assert.equal(match('confirmed',[{...june,reversed:true}]),1);
  assert.equal(match('draft',[],'5'),1);
  assert.equal(match('cancelled'),0);
});

test('completed months, reversals, rates and one-off changes survive a future register year',()=>{
  const positions=balances(registry);
  assert.deepEqual(positions.map(p=>[p.ended,p.lines.length,totalCents(p.lines)]),[[true,17,120000],[true,1,6000]]);
  const previous=groupBalances(positions,l=>!l.current && l.month<'2027').flatMap(p=>p.lines);
  assert.equal(previous.length,18);
  assert.equal(totalCents(previous),126000);
  assert.deepEqual(['2024','2025','2026'].map(y=>totalCents(previous.filter(l=>l.month.startsWith(y)))),[24000,86000,16000]);
  const filtered=filterPositions(positions,registry.parties,{owner:'5',search:'xx111',park:'sud',building:'b'},p=>String(p.id));
  assert.deepEqual(filtered.map(p=>p.lines.map(l=>l.month)),[['2024-08']]);
  assert.equal(registerRows(registry,2027,{search:'xx111'},p=>String(p.id)).length,0);
});

test('current rent is separate, holidays, deposits, legacy, overlaps and unknown amounts do not become debt',()=>{
  const partial={...registry,today:'2024-08-02',receipts:[{...receipts[1],kind:'deposit'}],
    contracts:[{...b,prices:[{kind:'exception',month:'2024-07',amount:'0'}]}]};
  assert.deepEqual(balances(partial)[0].lines,[{month:'2024-06',cents:6000,current:false},{month:'2024-08',cents:6000,current:true}]);
  for(const contracts of [[b,{...b,id:3,plates:[]}],[{...b,monthly_rent:null}],[{...b,first_due:null}],
    [{...b,tenant_id:null}],[{...b,start_date:'2025-01-01'}],[a,{...a,id:3,first_due:'2026-01-01'}]]) {
    const result=balances({...partial,contracts});
    assert.ok(result.every(p=>p.review && p.reason && !p.lines.length));
  }
});

test('a direct December selection can skip November or fill the gap, including across New Year',()=>{
  const index=receiptIndex(receipts);
  const oldest=oldestDue(a,registry.today,index);
  assert.equal(oldest.month,'2024-10');
  const chosen=[oldest,yearOptions(a,2024,index)[11]];
  const result=paymentRange(a,index,oldest,chosen);
  assert.equal(totalCents(chosen),12000);
  assert.deepEqual(result.gaps.map(l=>l.month),['2024-11']);
  assert.equal(totalCents(result.range),18000);
  assert.equal(totalCents(paymentRange(a,index,oldest,[...chosen,yearOptions(a,2025,index)[0]]).range),24000);
  const long={...a,end_date:null};
  assert.equal(paymentRange(long,index,oldest,[{month:'2034-09'}]).range.length,120);
  assert.equal(paymentRange(long,index,oldest,[{month:'2034-10'}]).range.length,121);
});

test('a 60% owner has two forecast months but only one paid out, costs are included once',()=>{
  const row=registerRows(registry,2024,{owner:'5'},p=>String(p.id))[0];
  assert.equal(row.total,12000);
  assert.equal(ownerForecast(row,2024,'5'),7200);
  const item={receipt_id:2,cents:3300,lines:[{month:'2024-07',gross:3600,expense:300,cents:3300}]};
  const payout={kind:'payout',owner_id:5,cents:3300,items:[item]};
  const result=ownerStatement({owner_due:[{...item,owner_id:4}],outflows:[payout,{...payout,owner_id:4}]},'5');
  assert.deepEqual([result.gross,result.expenses,result.paid,result.net],[3600,300,3300,0]);
  const split=(shares,owner)=>ownerForecast({unit:{shares},months:[1,1],total:2},2024,owner);
  const half=owners.map(s=>({...s,share:'50'}));
  assert.equal(split(half,'4'),2);
  assert.equal(split(half,'5'),0);
  assert.equal(split([half[0]],'4'),null);
});

test('owner totals reconcile by receipt, including multi-receipt payouts and fully expensed shares',()=>{
  const item=(id,gross,expense)=>({receipt_id:id,cents:gross-expense,
    lines:[{month:'2025-05',gross,expense,cents:gross-expense}]});
  const posted={id:1,kind:'payout',owner_id:5,cents:7200,items:[item(1,3600,300),item(2,3900,0)]};
  const state={owner_due:[{...item(3,2400,100),owner_id:5},{...item(3,3600,150),owner_id:4}],
    owner_expenses_only:[{receipt_id:4,owner_id:5,lines:item(4,6000,6000).lines}],outflows:[posted]};
  const view=ownerStatement(state,'5');
  assert.deepEqual([view.gross,view.expenses,view.paid,view.net],[15900,6400,7200,2300]);
  assert.deepEqual(view.items.map(r=>[r.receipt_id,r.owner_id,r.collectedShare,r.costs,r.paidOut,r.toPay]),[
    [3,5,2400,100,0,2300],[1,5,3600,300,3300,0],[2,5,3900,0,3900,0],[4,5,6000,6000,0,0],
  ]);
  assert.equal(view.items[1].payout,posted);
  assert.equal(ownerStatement(state,'',id=>id===4).net,3450);
});

test('a till is independent of the author and of subsequent custody, bank reversals never enter cash',()=>{
  const entries=[{...receipts[0],holder_id:9},{...receipts[1],method:'bank'},receipts[2]];
  const event=(id,kind,actor_id)=>({id,kind,actor_id,items:[{receipt_id:id}]});
  const log=cashHistory([event(1,'expense',7),event(2,'reverse',9),event(3,'reverse',9)],entries);
  assert.deepEqual(log.map(f=>[f.id,f.actor_id,f.till]),[[1,7,7],[3,9,7]]);
  assert.deepEqual(cashTotals([{pending:true,balance_cents:5500},{cents:6000}]),{total:11500,reserved:5500,available:6000});
});

test('document totals separate original reversals, deposits held, and the exact month or movement',()=>{
  const rows=[receipt(1,1,['2024-07','2024-08']),receipt(2,1,['2024-01','2024-02']),
    receipt(3,1,['2024-03']),receipt(4,1,['2024-04']),
    {...receipt(5,1,[]),kind:'deposit',cents:12000,balance_cents:0},
    {...receipts[2],id:6,movement_id:2010},{...receipts[2],id:7,movement_id:2011}];
  assert.deepEqual(receiptTotals(rows),{count:5,valid:48000,voided:12000,held:0});
  for (const q of ['08/2024','2024-08','agosto 2024','agosto']) {
    const {filtered,competence}=searchReceipts(rows,q,'it-IT');
    assert.deepEqual(filtered.map(r=>r.id),[1,6,7]);
    assert.equal(competence,6000);
  }
  assert.equal(searchReceipts(rows,'05/08/2024','it-IT').filtered.length,7);
  for(const q of ['#201','201']) assert.deepEqual(searchReceipts(rows,q,'en-GB').filtered,[rows[0]]);
});

test('both locale files cover rental controls and dynamic labels',()=>{
  const dir=new URL('../src/pages/',import.meta.url);
  const pages=readdirSync(dir).filter(f=>/^Rental.*jsx$/.test(f)).map(f=>readFileSync(new URL(f,dir),'utf8')).join('\n');
  const keys=[...pages.matchAll(/label\('([\w]+)'\)/g)].map(m=>m[1]);
  keys.push('previousYears','yearOpen','currentOpen','allArrears','pendingCash','cashInCare','heldDeposits',
    'missingShares','firstHalf','secondHalf','showMenu','hideMenu','monthShare','legacyContract',
    ...['expense','reverse','refund','payout'].flatMap(k=>['op_'+k,'confirm_'+k]),
    ...['expense','reverse','refund'].flatMap(k=>['do_'+k,k+'Hint']),
    ...['pending','received','cancelled'].map(k=>'batch_'+k),
    ...['create','details','term','rate','exception'].map(k=>'action_'+k));
  const locales=['it','en'].map(lang=>JSON.parse(readFileSync(new URL('../src/i18n/'+lang+'.json',import.meta.url))));
  for (const locale of locales) {
    for (const key of keys) assert.ok(locale['rentals.'+key],key);
    for (const key of Object.keys(locales[0]).filter(k=>k.startsWith('rentals.'))) assert.ok(locale[key],key);
  }
});

test('counts payments on paper once before and after the remaining share is disbursed',()=>{
  const share={receipt_id:14,owner_id:1,cents:1200,lines:[{gross:2400,expense:200,paid:1000,cents:1200}]};
  const before=ownerStatement({owner_due:[share]},1);
  assert.deepEqual([before.gross,before.expenses,before.paid,before.net],[2400,200,1000,1200]);
  const after=ownerStatement({outflows:[{kind:'payout',owner_id:1,items:[share]}]},1);
  assert.deepEqual([after.gross,after.expenses,after.paid,after.net],[2400,200,2200,0]);
});
