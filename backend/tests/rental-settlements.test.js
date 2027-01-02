import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { close, query, resetDb, seedLegacyModules } from './_db.js';

let server, base, company, other, operator, viewer, admin, outsider;

async function request(path = '', data, actor = /^\/(units|parties)(\/|$)/.test(path) ? admin : operator, method = data ? 'POST' : 'GET', target = company) {
  const token = jwt.sign({ user_id: actor, default_company_id: target }, process.env.JWT_SECRET);
  const response = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + token,
    'X-Company-Id': String(target), 'Content-Type': 'application/json' },
  body: data ? JSON.stringify(data) : undefined });
  return { status: response.status, body: response.status===204 ? null : await response.json() };
}

test.before(async () => {
  process.env.JWT_SECRET ||= 'test_rental_registry';
  await resetDb({ modules: true });
  [company, other] = (await query("INSERT INTO companies(name) VALUES ('Test A'),('Test B') RETURNING id")).rows.map(r => r.id);
  for (const id of [company, other]) await seedLegacyModules(id);
  [operator, viewer, admin, outsider] = (await query(`INSERT INTO users(company_id,email,password_hash,role)
    VALUES ($1,'operator@local.example','x','operatore'),($1,'viewer@local.example','x','viewer'),
    ($1,'admin@local.example','x','admin'),($2,'other@local.example','x','admin') RETURNING id`,
  [company, other])).rows.map(r => r.id);
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/api/rentals';
});
test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await close();
});

const nonce = () => randomBytes(16).toString('hex');

let boss, lease, unit, cash, bank, first, second;
const debit = (kind,r,cents,extra={})=>({kind,receipt_id:r.id,cents,reason:'Prova',request_key:nonce(),...extra});
const out = (data,actor=boss)=>request('/outflows',data,actor);
const receive = (id,cents)=>request('/handovers/'+id,{action:'received',cents},boss,'PUT');
const prepare = (r,cents)=>request('/handovers',{receipt_ids:[r.id],cents});
// December stays open, and the January/February receipts are reversed below.
const prior=['2024-12','2025-01','2025-02'];
const collect = (months,cents,account=cash,actor=operator,prior_open=months.length
  ? prior.filter(m=>m<months[0]) : undefined)=>request('/receipts',{
  prior_open,
  contract_id:lease,revision:1,method:account===cash?'cash':'bank',account_id:account,months,cents,
  kind:months.length?'rent':'deposit',request_key:nonce()},actor);
const view = async()=> (await request('',null,boss)).body;
const balance = async id=>Number((await query('SELECT balance FROM accounts WHERE id=$1',[id])).rows[0].balance);
const payout = (owner_id,rows)=>({kind:'payout',owner_id,request_key:nonce(),selections:rows.map(({receipt_id,lines})=>({receipt_id,lines})),
  cents:rows.reduce((s,x)=>s+x.cents,0)});

test('set up a 60 EUR lease and a change of ownership effective in July', async()=>{
  boss = (await query(`INSERT INTO users(company_id,email,password_hash,role,is_super_admin)
    VALUES ($1,'manager@local.example','x','admin',true) RETURNING id`,[company])).rows[0].id;
  [cash,bank]=(await query(`INSERT INTO accounts(company_id,name,type) VALUES
    ($1,'Cash','cash'),($1,'Bank','bank') RETURNING id`,[company])).rows.map(a=>a.id);
  const party = async(role,last_name)=>(await request('/parties',{role,kind:'person',first_name:'Demo',last_name})).body.saved_id;
  first=await party('owner','A');
  second=await party('owner','B');
  const tenant_id=await party('tenant','C');
  unit=(await request('/units',{name:'Box 4',kind:'garage',shares:[{party_id:first,share:'100'}]})).body.saved_id;
  const u=await request('/units/'+unit,{revision:1,kind:'garage',shares_from:'2024-07',
    shares:[{party_id:first,share:40},{party_id:second,share:60}]},boss,'PUT');
  assert.equal(u.status,200,JSON.stringify(u.body));
  assert.equal(u.body.units[0].ownership.length,2);
  lease=(await request('/contracts',{property_id:unit,tenant_id,start_date:'2024-06-01',first_due:'2024-06',
    monthly_rent:'60',deposit:'120'},boss)).body.saved_id;
  assert.equal((await request('/operators/'+operator,{enabled:true,name:'Prova'},boss,'PUT')).status,200);
});

test('deposits never pay rent or become owner funds, return only from custody and within balance',async()=>{
  const dep=await collect([],12000);
  assert.equal(dep.status,201,JSON.stringify(dep.body));
  const r=dep.body.receipts[0];
  assert.equal(r.kind,'deposit');
  assert.equal(r.snapshot.unit_kind,'garage');
  assert.equal((await collect([],1)).status,409);
  assert.equal((await query('SELECT * FROM rental_paid_months')).rowCount,0);
  assert.equal((await request('/contracts/'+lease,{action:'details',revision:1,deposit:'10',reason:'Test'},boss,'PUT')).status,409);
  assert.equal((await out(debit('refund',r,100))).status,409);
  assert.equal((await out(debit('expense',r,100),operator)).status,409);
  const pending=await prepare(r,12000);
  assert.equal((await receive(pending.body.handovers[0].id,12000)).status,200);
  assert.deepEqual((await view()).owner_due,[]);
  assert.equal((await out(debit('refund',r,500),operator)).status,403);
  const refund=debit('refund',r,7500);
  const attempts=await Promise.all([out(refund),out(refund)]);
  assert.deepEqual(attempts.map(x=>x.status).sort(),[200,201]);
  assert.equal((await out({...refund,cents:1})).status,409);
  assert.equal((await out(debit('refund',r,4501))).status,409);
  assert.equal((await out(debit('reverse',r,12000))).status,409);
  assert.equal((await out(debit('refund',r,4500))).status,201);
  assert.equal(await balance(cash),0);
});

test('costs reduce custody and gross rent exactly once, payout follows the month and freezes each share',async()=>{
  const pay=await collect(['2024-06','2024-07'],12000);
  const r=pay.body.receipts[0];
  assert.equal((await out(debit('expense',r,1))).status,409);
  assert.equal((await out(debit('expense',r,1000,{reason:' '}),operator)).status,400);
  const fee=await out(debit('expense',r,1000),operator);
  assert.equal(fee.status,201,JSON.stringify(fee.body));
  assert.equal(fee.body.receipts[0].balance_cents,11000);
  assert.equal((await prepare(r,12000)).status,409);
  assert.equal((await view()).owner_due.length,0);
  const hand=(await prepare(r,11000)).body.handovers[0];
  assert.equal(hand.net_lines[r.id],11000);
  assert.equal((await out(debit('expense',r,100),operator)).status,409);
  assert.equal((await receive(hand.id,11000)).status,200);
  const rows=(await view()).owner_due;
  assert.deepEqual(rows.map(x=>[x.owner_id,x.cents]),[[first,7700],[second,3300]]);
  const a=payout(first,[rows[0]]);
  assert.equal((await out(a,operator)).status,403);
  assert.equal((await out({...a,cents:999})).status,409);
  assert.equal((await out({...a,selections:[{receipt_id:r.id,lines:[]}]})).status,409);
  const done=await out(a);
  assert.equal(done.status,201);
  assert.equal(done.body.outflows[0].items[0].lines[1].expense,200);
  assert.equal((await out({...a,request_key:nonce()})).status,409);
  assert.equal((await out(debit('expense',r,1))).status,409);
  assert.equal((await request('/units/'+unit,{revision:2,kind:'garage',shares_from:'2024-07',
    shares:[{party_id:first,share:100}]},boss,'PUT')).status,409);
  assert.equal((await out(payout(second,[rows[1]]))).status,201);
  assert.equal(await balance(cash),0);
  assert.equal((await view()).owner_due.length,0);
  assert.equal((await query("SELECT * FROM transactions WHERE rental_code IS NULL")).rowCount,0);
});

test('reversals are compensating entries, keep the old document and open the original months once',async()=>{
  const r=(await collect(['2024-08'],6000,bank)).body.receipts[0];
  const undo=debit('reverse',r,6000);
  assert.equal((await out(undo,viewer)).status,403);
  assert.equal((await out(undo,operator)).status,403);
  assert.equal((await request('/outflows',undo,boss,'POST',other)).status,404);
  assert.equal((await out({...undo,reason:''})).status,400);
  assert.equal((await out({...undo,cents:5999})).status,409);
  const both=await Promise.all([out(undo),out({...undo,request_key:nonce()})]);
  assert.deepEqual(both.map(x=>x.status).sort(),[201,409]);
  assert.equal(await balance(bank),0);
  const again=await collect(['2024-08'],6000,bank);
  assert.equal(again.status,201);
  assert.equal(again.body.receipts.find(x=>x.id===r.id).reversed,true);
  assert.notEqual(again.body.receipts[0].code,r.code);
  assert.equal((await query("SELECT * FROM audit_log WHERE action='rental.reverse'")).rowCount,1);
  assert.equal((await query('SELECT * FROM transactions WHERE id=$1',[r.movement_id])).rowCount,1);
});

test('multiple bank receipts settle only once and the operator cannot see the manager payout history',async()=>{
  const pay=await collect(['2024-09'],6000,bank);
  assert.equal(pay.status,201);
  const due=(await view()).owner_due.filter(x=>x.owner_id===second);
  assert.equal(due.length,2);
  const batch=payout(second,due);
  assert.equal((await out({...batch,selections:[batch.selections[0],batch.selections[0]]})).status,400);
  const posted=await out(batch);
  assert.equal(posted.status,201);
  assert.equal(posted.body.outflows[0].items.length,2);
  assert.equal(posted.body.outflows[0].cents,7200);
  const payment=posted.body.outflows[0];
  assert.deepEqual(posted.body.rental_postings.find(p=>p.id===payment.movement_id),{
    id:payment.movement_id,code:payment.code,type:'expense',cents:7200,
    entries:[{account_id:bank,method:'bank',direction:'out',cents:7200}],
  });
  assert.equal(pay.body.rental_postings,undefined);
  assert.deepEqual((await request('',null,boss,'GET',other)).body.rental_postings,[]);
  assert.equal((await out(batch)).status,200);
  assert.equal((await out({...batch,request_key:nonce()})).status,409);
  assert.equal(await balance(bank),48);
  const scoped=(await request()).body;
  assert.equal(scoped.rental_postings,undefined);
  assert.ok(scoped.outflows.length>0 && scoped.outflows.every(o=>o.actor_id===operator));
  assert.deepEqual(scoped.owner_due,[]);
  assert.equal(scoped.receipts[0].balance_cents,2400);
  assert.equal((await out(payout(first,posted.body.owner_due))).status,201);
  assert.equal(await balance(bank),0);
});

test('missing historical shares block payment until the gap is filled without changing later owners',async()=>{
  const setShares=(revision,shares_from,shares)=>request('/units/'+unit,
    {revision,kind:'garage',shares_from,shares},boss,'PUT');
  assert.equal((await setShares(2,'2024-10',[])).status,200);
  assert.equal((await setShares(3,'2024-11',[{party_id:second,share:100}])).status,200);
  assert.equal((await collect(['2024-10','2024-11'],12000,bank)).status,201);
  const before=await view();
  assert.equal(before.receipts[0].missing_shares,true);
  assert.deepEqual(before.owner_due,[]);
  const corrected=await setShares(4,'2024-10',[{party_id:first,share:100}]);
  assert.equal(corrected.status,200);
  assert.equal(corrected.body.units[0].shares[0].party_id,second);
  assert.deepEqual(corrected.body.owner_due.map(x=>[x.owner_id,x.cents]),[[first,6000],[second,6000]]);
});

test('allocation preserves the last cent even for large weights',async()=>{
  const { apportion }=await import('../src/services/rentalSettlements.js');
  assert.deepEqual(apportion(1,[50,50]),[1,0]);
  assert.deepEqual(apportion(999999999999,[500000000000,499999999999]),[500000000000,499999999999]);
});

test('one manager reverses bank and cash for another operator without changing custody or leaking history',async()=>{
  const before = [await balance(cash),await balance(bank)];
  const receipts = [];
  for (const [month,account] of [['2025-01',bank],['2025-02',cash]]) {
    const r=(await collect([month],6000,account)).body.receipts[0];
    receipts.push(r.id);
    assert.equal((await out(debit('reverse',r,6000))).status,201);
  }
  const manager=await view();
  const reversed=manager.outflows.filter(f=>f.items.some(i=>receipts.includes(i.receipt_id)));
  assert.equal(reversed.length,2);
  assert.ok(reversed.every(f=>f.actor_id===boss));
  assert.ok(manager.receipts.filter(r=>receipts.includes(r.id)).every(r=>
    r.reversed && r.balance_cents===0 && r.holder_id===operator));
  assert.deepEqual([await balance(cash),await balance(bank)],before);
  for (const actor of [operator,viewer]) {
    const state=(await request('',null,actor)).body;
    assert.ok(state.outflows.every(f=>f.actor_id===actor));
    assert.deepEqual(state.owner_due,[]);
    assert.equal(state.owner_expenses_only,undefined);
  }
});

test('a partial net handover stays reserved on a bad count, moves once and preserves the original expense',async()=>{
  const firstSlip=(await collect(['2025-03'],6000)).body.receipts[0];
  const rest=(await collect(['2025-04'],6000)).body.receipts[0];
  assert.equal((await out(debit('expense',firstSlip,500),operator)).status,201);
  const count=async()=> (await query('SELECT count(*) FROM transactions WHERE company_id=$1',[company])).rows[0].count;
  const before=await count();
  const batch=(await prepare(firstSlip,5500)).body.handovers[0];
  assert.equal((await receive(batch.id,6000)).body.error_code,'RENTAL_COUNT');
  const slip=(state,id)=>state.receipts.find(r=>r.id===id);
  const waiting=await view();
  assert.ok(slip(waiting,firstSlip.id).pending);
  assert.equal(slip(waiting,firstSlip.id).holder_id,operator);
  assert.ok(!waiting.owner_due.some(row=>row.receipt_id===firstSlip.id));
  assert.equal((await receive(batch.id,5500)).status,200);
  assert.equal((await receive(batch.id,5500)).status,409);
  const state=await view();
  assert.equal(slip(state,firstSlip.id).holder_id,boss);
  assert.equal(slip(state,firstSlip.id).balance_cents,5500);
  assert.equal(slip(state,rest.id).holder_id,operator);
  assert.equal(slip(state,rest.id).balance_cents,6000);
  assert.equal(state.outflows.find(f=>f.items[0].receipt_id===firstSlip.id).actor_id,operator);
  assert.equal(await count(),before);
  assert.equal((await out(debit('expense',firstSlip,5500))).status,201);
  const final=await view();
  assert.ok(!final.owner_due.some(row=>row.receipt_id===firstSlip.id));
  assert.equal(final.owner_expenses_only.find(row=>row.receipt_id===firstSlip.id).lines[0].expense,6000);
});

test('a fully spent receipt in another till reaches the owner statement without a handover or payout',async()=>{
  const before=await balance(cash);
  const receipt=(await collect(['2025-05'],6000)).body.receipts[0];
  const match=row=>row.receipt_id===receipt.id;
  assert.equal((await out(debit('expense',receipt,500),operator)).status,201);
  const partial=await view();
  assert.ok(!partial.owner_due.some(match));
  assert.ok(!partial.owner_expenses_only.some(match));
  assert.equal((await out(debit('expense',receipt,5500),operator)).status,201);
  assert.equal((await prepare(receipt,0)).status,409);
  const manager=await view();
  const source=manager.receipts.find(r=>r.id===receipt.id);
  assert.equal(source.holder_id,operator);
  assert.equal(source.balance_cents,0);
  assert.equal(source.expenses,6000);
  assert.equal(await balance(cash),before);
  assert.ok(!manager.owner_due.some(match));
  const rows=manager.owner_expenses_only.filter(match);
  assert.equal(rows.length,1);
  assert.equal(rows[0].owner_id,second);
  assert.deepEqual(rows[0].lines.map(l=>[l.month,l.gross,l.expense,l.cents]),[['2025-05',6000,6000,0]]);
  for (const actor of [operator,viewer]) {
    const state=(await request('',null,actor)).body;
    assert.equal(state.owner_expenses_only,undefined);
    assert.deepEqual(state.owner_due,[]);
  }
});

test('fully spent cash without ownership remains identifiable until the correct shares are available',async()=>{
  const {financialView}=await import('../src/services/rentalSettlements.js');
  const statement=ownership=>financialView({
    operator_id:boss,can_adjust_month:true,units:[{property_id:unit,ownership}],
    receipts:[{id:7,kind:'rent',method:'cash',holder_id:operator,cents:6001,
      snapshot:{property_id:unit,lines:[{month:'2025-01',cents:6001}]}}],
    outflows:[{kind:'expense',items:[{receipt_id:7,cents:6001}]}],
  });
  const missing=statement([]);
  assert.equal(missing.receipts[0].missing_shares,true);
  assert.equal(missing.receipts[0].balance_cents,0);
  assert.deepEqual(missing.owner_expenses_only,[]);
  const assigned=statement([{month:'2025-01',shares:[{party_id:first,share:40},{party_id:second,share:60}]}]);
  assert.deepEqual(assigned.owner_due,[]);
  assert.deepEqual(assigned.owner_expenses_only.map(r=>[r.owner_id,r.lines[0].gross,r.lines[0].expense]),
    [[first,2400,2400],[second,3601,3601]]);
});

test('the server rejects 121 months and posts an entire 120-month range once',async()=>{
  const months=Array.from({length:121},(_,i)=>
    String(2027+Math.floor(i/12))+'-'+String(1+i%12).padStart(2,'0'));
  const tooMany=await collect(months,121*6000,bank);
  assert.equal(tooMany.status,400);
  assert.equal(tooMany.body.error_code,'RENTAL_INVALID');
  const today=(await view()).today.slice(0,7);
  const intervening=Array.from({length:19},(_,i)=>new Date(Date.UTC(2025,5+i,1)).toISOString().slice(0,7));
  const accepted=await collect(months.slice(0,120),120*6000,bank,operator,[...prior,...intervening].filter(m=>m<=today));
  assert.equal(accepted.status,201);
  const r=accepted.body.receipts[0];
  assert.equal(r.snapshot.lines.length,120);
  assert.equal((await query('SELECT id FROM transactions WHERE rental_code=$1',[r.code])).rowCount,1);
});

test('legacy receipts resolve the documented outflow beneficiary exactly once',async()=>{
  // These fixtures were posted by the current API. Clear their direct links
  // only in this isolated test schema to reproduce pre-directory history.
  const source=(await query(`SELECT o.movement_id,o.kind,
      CASE WHEN o.kind='payout' THEN owner.contact_id
           WHEN o.kind IN ('reverse','refund') THEN tenant.contact_id END AS expected
    FROM rental_outflows o
    JOIN rental_outflow_items i ON i.company_id=o.company_id AND i.outflow_id=o.id
    JOIN rental_funds f ON f.company_id=i.company_id AND f.id=coalesce(i.receipt_id,i.carry_id)
    JOIN rental_terms l ON l.company_id=f.company_id AND l.contract_id=f.contract_id
    JOIN rental_parties tenant ON tenant.company_id=l.company_id AND tenant.id=l.tenant_id
    LEFT JOIN rental_parties owner ON owner.company_id=o.company_id AND owner.id=o.owner_id
    WHERE o.company_id=$1`,[company])).rows;
  assert.ok(source.some(x=>x.kind==='refund' && x.expected));
  assert.ok(source.some(x=>x.kind==='payout' && x.expected));
  assert.ok(source.some(x=>x.kind==='expense' && x.expected===null));
  assert.ok(source.some(x=>x.kind==='reverse' && x.expected));
  assert.ok(new Set(source.map(x=>x.movement_id)).size<source.length);
  await query('UPDATE transactions SET contact_id=NULL WHERE company_id=$1 AND id=ANY($2::int[])',
    [company,source.map(x=>x.movement_id)]);
  const all=await request('/../transactions?limit=200',null,admin);
  assert.equal(all.status,200);
  for(const x of source){
    assert.deepEqual(all.body.filter(row=>row.id===x.movement_id).map(row=>row.contact_id),[x.expected]);
  }
});

test('rental-only desk posts exactly once without ledger access and can separately read the manager statement',async()=>{
  await query(`INSERT INTO user_companies(user_id,company_id,role,access_scope)
    VALUES ($1,$2,'operatore','real_estate')
    ON CONFLICT(user_id,company_id) DO UPDATE SET access_scope='real_estate'`,[operator,company]);
  const permissions = view_statements => request('/operators/'+operator,
    {name:'Desk',enabled:true,manage_contracts:true,view_statements},boss,'PUT');
  assert.equal((await permissions(false)).status,200);
  const tenant_id=(await request('/parties',{role:'tenant',kind:'person',first_name:'Demo',last_name:'Desk'})).body.saved_id;
  const property_id=(await request('/units',{name:'Box 73',kind:'garage',shares:[{party_id:first,share:'100'}]})).body.saved_id;
  const contract=await request('/contracts',{property_id,tenant_id,start_date:'2026-01-01',first_due:'2026-01',monthly_rent:'100'});
  assert.equal(contract.status,201);
  const checkPrivate = state=>{
    assert.equal(state.rentals_only,true);
    assert.equal(state.can_view_statements,false);
    for (const key of ['owner_due','owner_expenses_only','statement_payments','rental_postings','directory_choices'])
      assert.equal(state[key],undefined,key);
    assert.deepEqual(state.available,[]);
    assert.deepEqual(state.carryovers,[]);
    assert.ok(state.payment_accounts.every(a=>a.balance===undefined));
    assert.ok(state.receipts.every(r=>r.movement_id===undefined && r.snapshot.contact_id===undefined));
    assert.ok(state.outflows.every(f=>f.movement_id===undefined && f.actor_id===operator));
  };
  checkPrivate(contract.body);
  for (const path of ['/../transactions','/../accounts','/directory','/carryovers/movements'])
    assert.equal((await request(path)).status,403,path);
  assert.equal((await request('/carryovers',{})).status,403);
  assert.equal((await request('/parties',{role:'tenant',directory:{action:'link',id:1}},operator)).status,403);
  const payment={contract_id:contract.body.saved_id,revision:1,method:'cash',account_id:cash,months:['2026-01'],
    cents:10000,request_key:nonce()};
  const posted=await request('/receipts',payment);
  assert.equal(posted.status,201);
  checkPrivate(posted.body);
  const receipt=posted.body.receipts.find(r=>r.id===posted.body.receipt_id);
  assert.equal((await request('/receipts',payment)).status,200);
  assert.equal((await query('SELECT id FROM transactions WHERE company_id=$1 AND rental_code=$2',[company,receipt.code])).rowCount,1);
  const expense=await out(debit('expense',receipt,1000),operator);
  assert.equal(expense.status,201);
  checkPrivate(expense.body);
  assert.equal((await permissions(true)).status,200);
  const read=async()=> (await request()).body;
  assert.equal((await request('/permissions')).body.can_view_statements,true);
  assert.equal((await read()).owner_due.some(x=>x.receipt_id===receipt.id),false);
  const batch=(await prepare(receipt,9000)).body.handovers.find(h=>h.receipt_ids.includes(receipt.id));
  assert.equal((await receive(batch.id,9000)).status,200);
  const delegated=await read();
  assert.equal(delegated.can_adjust_month,false);
  assert.deepEqual(delegated.owner_due,(await view()).owner_due);
  const row=delegated.owner_due.find(x=>x.receipt_id===receipt.id);
  assert.equal(row.cents,9000);
  assert.equal((await out(payout(first,[row]),operator)).status,403);
  assert.equal((await out(payout(first,[row]))).status,201);
  const paid=(await read()).statement_payments.find(x=>x.items.some(i=>i.receipt_id===receipt.id));
  assert.equal(paid.owner_id,first);
  assert.equal(paid.movement_id,undefined);
  assert.equal(paid.reason,undefined);
  assert.equal((await permissions(false)).status,200);
  checkPrivate(await read());
});
