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
  manager = (await query(`INSERT INTO users(company_id,email,password_hash,role,is_super_admin)
    VALUES ($1,'manager@local.example','x','admin',true) RETURNING id`,[company])).rows[0].id;
  cash = (await query("INSERT INTO accounts(company_id,name,type) VALUES ($1,'Cassa','cash') RETURNING id",[company])).rows[0].id;
  await query("UPDATE accounts SET balance=1000 WHERE id=$1",[cash]);
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/api/rentals';
  assert.equal((await request('/operators/'+operator,{enabled:true,manage_contracts:true,name:'Ada'},manager,'PUT')).status,200);
});
test.after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await close();
});

const nonce = () => randomBytes(16).toString('hex');
let manager, cash;
async function contract(data={},target=company,actor=operator) {
  const post = (path,body) => request(path,body,path==='/contracts' || target!==company ? actor : admin,'POST',target);
  const unit = data.property_id || (await post('/units',{name:'Box 051',complex:'Parco Prova',kind:'garage',shares:[]})).body.saved_id;
  const tenant = data.tenant_id || (await post('/parties',{role:'tenant',kind:'person',first_name:'Ada',last_name:'Test'})).body.saved_id;
  const res = await post('/contracts',{property_id:unit,tenant_id:tenant,start_date:'2022-01-03',
    first_due:'2024-06',monthly_rent:'60',deposit:'120',...data});
  assert.equal(res.status,201,JSON.stringify(res.body.error));
  return res.body.contracts.find(c=>c.id===res.body.saved_id);
}

const line = (state='paid',source='Registro, pag. 9',cents=6000) => ({state,source,cents});
const sheet = (entries,action='draft',version=0,more={})=>({company_id:company,request_key:nonce(),
  cutoff:'2027-01',entries,receipts:{},action,version,revision:1,...more});
const opening = (c,body,actor=operator,target=company)=>request('/contracts/'+c.id+'/opening',body,actor,'POST',target);
function data(c,details={},actor=manager) {
  return {contract_id:c.id,company_id:company,version:0,request_key:nonce(),action:'draft',
    details:{period:'deposit',gross:12000,returned:2000,expense:0,settled:{},source:'Carta 1',
      expense_note:'',account_id:cash,holder_id:actor,mode:'balance',counted:10000,...details}};
}
const post=(payload,actor=manager)=>request('/carryovers',payload,actor);
const act=(draft,action='confirm')=>({company_id:company,contract_id:draft.contract_id,details:draft.details,
  action,id:draft.id,version:draft.version,request_key:nonce(),reason:'Test'});
async function create(payload,actor=manager) {
  const {status,body}=await post(payload,actor);
  assert.equal(status,200,JSON.stringify(body.error_code));
  return body.carryovers.find(r=>r.id===body.carry_id);
}
const out=(receipt_id,kind,cents,actor=manager)=>request('/outflows',{kind,cents,receipt_id,
  request_key:nonce(),reason:'Test'},actor);
const ledger=async()=> (await query(`SELECT (SELECT count(*) FROM transactions) movements,
  (SELECT count(*) FROM rental_receipts) receipts,(SELECT sum(last_number) FROM rental_counters) counter,
  (SELECT sum(balance) FROM accounts) balance`)).rows[0];

test('120 received, 20 already returned, 100 held once and only the real refund posts',async()=>{
  const c=await contract();
  const before=await ledger();
  const input=data(c,{},operator);
  assert.equal((await post(input,viewer)).status,403);
  assert.equal((await post(input,outsider)).status,403);
  assert.equal((await post({...input,company_id:other})).status,400);
  const draft=await create(input,operator);
  assert.equal((await post(input,operator)).body.replay,true);
  assert.equal((await post(act(draft),operator)).status,403);
  assert.equal((await post(act(draft),admin)).status,403);
  const confirm=act(draft);
  const replies=await Promise.all([post(confirm),post(confirm)]);
  assert.deepEqual(replies.map(r=>r.status),[200,200]);
  assert.equal(replies.filter(r=>r.body.replay).length,1);
  const state=replies[0].body;
  assert.deepEqual(state.carryovers[0].history.map(h=>h.status),['confirmed','draft']);
  assert.equal(state.opening_funds.length,1);
  assert.equal(state.opening_funds[0].balance_cents,10000);
  assert.deepEqual(state.owner_due,[]);
  assert.deepEqual(await ledger(),before);
  assert.equal((await post(data(c))).status,409);
  assert.equal((await request('/receipts',{kind:'deposit',contract_id:c.id,months:[],revision:1,method:'cash',
    account_id:cash,cents:2001,request_key:nonce()},manager)).status,409);
  assert.equal((await out(draft.id,'reverse',10000)).status,409);
  assert.equal((await out(draft.id,'refund',10000,operator)).status,403);
  assert.equal((await out(draft.id,'refund',10000)).status,409);
  const batch=await request('/handovers',{receipt_ids:[draft.id],cents:10000},operator);
  assert.equal(batch.status,201);
  const received=await request('/handovers/'+batch.body.handovers[0].id,{action:'received',cents:10000},manager,'PUT');
  assert.equal(received.status,200);
  const refunds=await Promise.all([out(draft.id,'refund',10000),out(draft.id,'refund',10000)]);
  assert.deepEqual(refunds.map(r=>r.status).sort(),[201,409]);
  assert.equal((await post(act(state.carryovers[0],'cancel'))).status,409);
  assert.deepEqual(await ledger(),{...before,movements:'1',balance:'900.00'});
});

test('missing evidence, cash difference and incomplete ownership never release funds',async()=>{
  const c=await contract({first_due:'2026-12'});
  const before=await ledger();
  const d=await create(data(c,{source:'',counted:500}));
  assert.deepEqual(d.snapshot.problems,['RENTAL_CARRY_SOURCE','RENTAL_CARRY_COUNT']);
  assert.equal((await post(act(d))).status,409);
  const edit={...act(d,'draft'),details:{...d.details,source:'carta'}};
  const fixed=await create(edit);
  assert.equal((await post(act(fixed))).status,409);
  assert.equal((await post(act(fixed,'cancel'))).status,200);
  const r=data(c,{period:'2026-12',returned:0,gross:6000,counted:6000});
  assert.equal((await post(r)).status,409);
  const entries={'2026-12':line()};
  await opening(c,sheet(entries));
  assert.equal((await opening(c,sheet(entries,'confirm',1),manager)).status,200);
  const rent=await create(r);
  assert.ok(rent.snapshot.problems.includes('RENTAL_CARRY_SHARES'));
  assert.equal((await post(act(rent))).status,409);
  assert.deepEqual(await ledger(),before);
});

test('a linked cash entry cannot be reused, cancelled balances release the link',async()=>{
  const first=await contract(),second=await contract();
  const movement=(await query(`INSERT INTO transactions(company_id,date,type,amount_total)
    VALUES ($1,CURRENT_DATE,'income',100) RETURNING id`,[company])).rows[0].id;
  await query("INSERT INTO transaction_accounts(transaction_id,account_id,direction,amount) VALUES ($1,$2,'in',100)",[movement,cash]);
  const search='/carryovers/movements?contract_id='+first.id+'&account_id='+cash+'&cents=10000';
  const matches=await request(search);
  assert.equal(matches.status,200);
  assert.deepEqual(matches.body.items.map(m=>m.id),[movement]);
  assert.equal(matches.body.company_id,company);
  assert.equal((await request(search,undefined,viewer)).status,403);
  assert.equal((await request(search,undefined,manager,'GET',other)).status,404);
  assert.equal((await request(search.replace('10000','10001'))).body.items.length,0);
  assert.equal((await request(search+'&search=bad')).body.items.length,0);
  assert.equal((await request(search+'&search=%23'+movement)).body.items.length,1);
  assert.equal((await request(search.replace('10000','-1'))).status,400);
  const before=await ledger();
  const over=await contract({deposit:'1200'});
  const tooMuch=await create(data(over,{gross:120000,returned:0,counted:120000}));
  assert.equal((await post(act(tooMuch))).status,409);
  const mismatch=await contract();
  const wrong=await create(data(mismatch,{mode:'movement',movement_id:movement,returned:0,counted:12000}));
  assert.equal((await post(act(wrong))).status,409);
  const link={mode:'movement',movement_id:movement};
  const a=await create(data(first,link)),b=await create(data(second,link));
  const result=await post(act(a));
  assert.equal(result.status,200);
  assert.ok(result.body.rental_postings.some(p=>p.id===movement && p.code==='SI-'+a.id));
  assert.equal((await request(search)).body.items.length,0);
  assert.equal((await post(act(b))).status,409);
  const cancelled=await post(act(result.body.carryovers.find(r=>r.id===a.id),'cancel'));
  assert.equal(cancelled.status,200);
  const released=cancelled.body.carryovers.find(r=>r.id===a.id);
  assert.ok(!cancelled.body.rental_postings.some(p=>p.id===movement));
  assert.equal(released.movement_id,null);
  assert.equal((await request(search)).body.items[0].id,movement);
  assert.equal(released.details.movement_id,movement);
  assert.equal((await post(act(b))).status,200);
  assert.deepEqual(await ledger(),before);
});

test('month shares, previous payments, cost and new payout reconcile to the cent',async()=>{
  const owners=[];
  for(const name of ['Alfa','Beta']) owners.push((await request('/parties',{role:'owner',kind:'person',
    first_name:name,last_name:'Test'})).body.saved_id);
  const unit=(await request('/units',{name:'Due proprietari',kind:'garage',
    shares:owners.map((party_id,i)=>({party_id,share:i?'60':'40'}))})).body.saved_id;
  const c=await contract({first_due:'2026-12',property_id:unit});
  const entries={'2026-12':line()};
  await opening(c,sheet(entries));
  await opening(c,sheet(entries,'confirm',1),manager);
  const rent=await create(data(c,{period:'2026-12',returned:0,gross:6000,counted:4500,
    expense:500,expense_note:'Lampada',settled:{[owners[0]]:1000}}));
  const {body,status}=await post(act(rent));
  assert.equal(status,200);
  assert.deepEqual(body.owner_due.map(r=>r.cents),[1200,3300]);
  assert.equal((await opening(c,sheet({'2026-12':line('due')},'correct',2,{reason:'Test'}),manager)).status,409);
  const preview=body.owner_due[0].lines[0];
  assert.deepEqual([preview.gross,preview.expense,preview.paid,preview.cents],[2400,200,1000,1200]);
  const pay={kind:'payout',owner_id:owners[0],cents:1200,request_key:nonce(),
    selections:[{receipt_id:rent.id,lines:body.owner_due[0].lines}]};
  const result=await request('/outflows',pay,manager);
  assert.equal(result.status,201);
  const posted=result.body.outflows.find(o=>o.id===result.body.outflow_id);
  assert.deepEqual(posted.items[0].lines,[preview]);
  // The original version persisted gross minus the amount already paid.
  const legacy={...preview,gross:1400};
  delete legacy.paid;
  await query('UPDATE rental_outflow_items SET detail=$1 WHERE company_id=$2 AND outflow_id=$3',
    [JSON.stringify([legacy]),company,posted.id]);
  const read=await request('',undefined,manager);
  assert.deepEqual(read.body.outflows.find(o=>o.id===posted.id).items[0].lines,[preview]);
  assert.equal(result.body.opening_funds.find(f=>f.id===rent.id).balance_cents,3300);
  assert.equal((await request('/outflows',{...pay,request_key:nonce()},manager)).status,409);
});

test('legacy opening funds resolve the documented outflow beneficiary exactly once',async()=>{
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

  await query('UPDATE transactions SET contact_id=NULL WHERE company_id=$1 AND id=ANY($2::int[])',
    [company,source.map(x=>x.movement_id)]);
  const all=await request('/../transactions?limit=200',null,admin);
  assert.equal(all.status,200);
  for(const x of source){
    assert.deepEqual(all.body.filter(row=>row.id===x.movement_id).map(row=>row.contact_id),[x.expected]);
  }
});
