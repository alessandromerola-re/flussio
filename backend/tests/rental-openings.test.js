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
let manager, cash, tenant_id;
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
const collect = (c,month,revision=1)=>request('/receipts',{contract_id:c.id,revision,method:'cash',
  account_id:cash,cents:6000,months:[month],request_key:nonce()},manager);
const balances = async()=> (await query(`SELECT
  (SELECT count(*) FROM transactions) AS movements,(SELECT count(*) FROM rental_receipts) AS receipts,
  (SELECT sum(last_number) FROM rental_counters) AS counter,(SELECT sum(balance) FROM accounts) AS balance,
  (SELECT count(*) FROM rental_outflows) AS outflows,(SELECT count(*) FROM rental_handovers) AS handovers`)).rows[0];

test('31 historical months, a documented advance and no opening cash or counter movement', async()=>{
  manager = (await query(`INSERT INTO users(company_id,email,password_hash,role,is_super_admin)
    VALUES ($1,'manager@local.example','x','admin',true) RETURNING id`,[company])).rows[0].id;
  cash = (await query("INSERT INTO accounts(company_id,name,type) VALUES ($1,'Cassa','cash') RETURNING id",[company])).rows[0].id;
  await query("INSERT INTO rental_operators(company_id,user_id,display_name,manage_contracts) VALUES ($1,$2,'A',true),($3,$4,'B',true)",[company,operator,other,outsider]);
  const c=await contract();
  tenant_id=c.tenant_id;
  const before=await balances();
  const entries={};
  for(let i=0;i<31;i++) entries[new Date(Date.UTC(2024,5+i,1)).toISOString().slice(0,7)]=line();
  entries['2024-06']=entries['2026-10']=line('due');
  entries['2026-12']=line('review','Importo illeggibile');
  entries['2027-01']=line('paid','Blocchetto 2, anticipo');
  for(const actor of [viewer,outsider]) assert.equal((await opening(c,sheet(entries),actor)).status,403);
  const draft=sheet(entries);
  const first=await opening(c,draft);
  assert.equal(first.status,200,JSON.stringify(first.body.error));
  assert.equal((await opening(c,draft)).body.replay,true);
  assert.equal((await opening(c,sheet(entries))).status,409);
  assert.equal((await collect(c,'2024-06')).status,409);
  assert.equal((await collect(c,'2027-01')).status,409);
  const confirm=sheet(entries,'confirm',1);
  for(const actor of [operator,admin,viewer]) assert.equal((await opening(c,confirm,actor)).status,403);
  assert.equal((await opening(c,{...confirm,entries:{}},manager)).status,409);
  const results=await Promise.all([opening(c,confirm,manager),opening(c,confirm,manager),collect(c,'2024-07')]);
  assert.deepEqual(results.map(r=>r.status),[200,200,409]);
  assert.equal(results.filter(r=>r.body.replay).length,1);
  assert.equal((await opening(c,{...confirm,cutoff:'2027-02'},manager)).status,409);
  const saved=(await request('',undefined,manager)).body;
  assert.deepEqual(saved.contracts[0].opening.entries,entries);
  assert.equal(saved.contracts[0].opening.history.length,2);
  assert.equal(saved.owner_due.length,0);
  assert.deepEqual(await balances(),before);
  const coverage=await query(`SELECT count(*)::int AS n,sum(amount)::int AS amount FROM rental_paid_months
    WHERE contract_id=$1 AND receipt_id IS NULL AND month<'2027-01-01'`,[c.id]);
  assert.deepEqual(coverage.rows[0],{n:28,amount:1680});
  for(const month of ['2024-07','2026-12','2027-01']) assert.equal((await collect(c,month)).status,409);
  assert.equal((await request('/contracts/'+c.id,{revision:1,action:'rate',month:'2026-10',amount:70,reason:'Test'},manager,'PUT')).status,409);
  const fixed={...entries,'2026-12':line('paid','Pagina 15')};
  const correct=sheet(fixed,'correct',2,{reason:'Riscontro dicembre'});
  assert.equal((await opening(c,correct)).status,403);
  assert.equal((await opening(c,{...correct,reason:''},manager)).status,400);
  const result=await opening(c,correct,manager);
  assert.equal(result.status,200);
  assert.equal(result.body.contracts[0].opening.history[0].meta.changes[0].before.state,'review');
  assert.deepEqual(await balances(),before);
  const later=await collect(c,'2026-10');
  assert.equal(later.body.error_code,'RENTAL_PRIOR_OPEN');
  assert.deepEqual(await balances(),before);
  const paid=await collect(c,'2024-06');
  assert.equal(paid.status,201);
  assert.equal(paid.body.receipts[0].internal_number,1);
  assert.equal(paid.body.receipts[0].snapshot.lines[0].month,'2024-06');
  assert.equal((await request('/outflows',{kind:'reverse',reason:'Test',receipt_id:paid.body.receipt_id,
    cents:6000,request_key:nonce()},manager)).status,201);
  assert.equal((await collect(c,'2024-07')).status,409);
  assert.equal((await collect(c,'2024-06')).status,201);
});

test('partial drafts, invalid evidence, different companies and cancellation',async()=>{
  const c=await contract({tenant_id,first_due:'2026-11',end_date:'2026-12-01'});
  const before=await balances();
  const partial={'2026-11':line()};
  assert.equal((await opening(c,sheet({'2026-10':line()}))).status,400);
  assert.equal((await opening(c,sheet({'2026-11':line('paid','  ')}))).status,400);
  assert.equal((await opening(c,sheet({'2026-11':line('paid','A',3000)}))).status,409);
  assert.equal((await opening(c,sheet(partial),manager,other)).status,409);
  assert.equal((await opening(c,{...sheet(partial),company_id:other},manager,other)).status,404);
  assert.equal((await opening(c,sheet(partial))).status,200);
  assert.equal((await collect(c,'2026-12')).status,409);
  assert.equal((await opening(c,sheet(partial,'confirm',1),manager)).status,409);
  const cancel=sheet({},'cancel',1,{reason:'Scheda errata'});
  assert.equal((await opening(c,cancel,operator)).status,403);
  assert.equal((await opening(c,cancel,manager)).status,200);
  assert.equal((await opening(c,sheet(partial))).status,409);
  assert.deepEqual(await balances(),before);
  const second=await contract({first_due:'2026-11',end_date:'2026-12-01'},other,outsider);
  assert.equal((await opening(second,{...sheet(partial),company_id:other},outsider,other)).status,200);
  assert.equal((await request()).body.contracts.find(row=>row.id===c.id).opening.status,'cancelled');
  assert.equal((await request('',undefined,outsider,'GET',other)).body.contracts.length,1);
});

test('existing receipt prevails, cancelled leases, succession, rate changes and free months',async()=>{
  const c=await contract({first_due:'2026-10',end_date:'2026-12-12'});
  const successor=await contract({property_id:c.property_id,start_date:'2027-01-01',first_due:'2027-01'});
  const receipt=await collect(c,'2026-10');
  const entries={'2026-11':line('due'),'2026-12':line()};
  assert.equal((await opening(c,sheet(entries))).status,409);
  const receipts={'2026-10':receipt.body.receipt_id};
  assert.equal((await opening(c,sheet({...entries,'2026-10':line()},'draft',0,{receipts}))).status,409);
  assert.equal((await opening(c,sheet(entries,'draft',0,{receipts}))).status,200);
  const change=(action,month,amount,revision)=>request('/contracts/'+c.id,{action,month,amount,revision,reason:'Test'},manager,'PUT');
  assert.equal((await change('rate','2026-11',80,1)).status,200);
  assert.equal((await change('exception','2026-12',0,2)).status,200);
  assert.equal((await opening(c,sheet(entries,'confirm',1,{receipts,revision:3}),manager)).status,409);
  const updated={'2026-11':line('due','Registro',8000)};
  assert.equal((await opening(c,sheet(updated,'draft',1,{receipts,revision:3}))).status,200);
  assert.equal((await opening(c,sheet(updated,'confirm',2,{receipts,revision:3}),manager)).status,200);
  assert.equal((await collect(c,'2026-12',3)).status,409);
  assert.equal((await collect(successor,'2027-01')).status,201);
});

test('creating a lease from paper places earlier months on hold immediately and rolls back an invalid draft',async()=>{
  const c=await contract({tenant_id,opening:{cutoff:'2027-01',company_id:company,request_key:nonce()}});
  assert.equal(c.opening.status,'draft');
  assert.equal((await collect(c,'2024-06')).status,409);
  const before=await query('SELECT count(*) FROM contracts');
  const id=(await request('/units',{name:'Rollback',kind:'garage',shares:[]})).body.saved_id;
  const bad=await request('/contracts',{tenant_id,property_id:id,start_date:'2022-01-03',monthly_rent:60,
    opening:{cutoff:'2027-13',company_id:company,request_key:nonce()}});
  assert.equal(bad.status,400);
  assert.deepEqual((await query('SELECT count(*) FROM contracts')).rows,before.rows);
});

test('a correction cannot overwrite a new collection, including a simultaneous submission',async()=>{
  const c=await contract({first_due:'2026-12',tenant_id});
  const entries={'2026-12':line('due')};
  assert.equal((await opening(c,sheet(entries))).status,200);
  assert.equal((await opening(c,sheet(entries,'confirm',1),manager)).status,200);
  const correction=sheet({'2026-12':line()},'correct',2,{reason:'Controllo incrociato'});
  const results=await Promise.all([collect(c,'2026-12'),opening(c,correction,manager)]);
  assert.equal(results.filter(r=>r.status===409).length,1);
  assert.equal(results.filter(r=>[200,201].includes(r.status)).length,1);
  const paid=await query('SELECT receipt_id,opening_version FROM rental_paid_months WHERE company_id=$1 AND contract_id=$2',[company,c.id]);
  assert.equal(paid.rowCount,1);
  assert.notEqual(paid.rows[0].receipt_id===null,paid.rows[0].opening_version===null);
});
