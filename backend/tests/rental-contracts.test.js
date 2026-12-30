import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { close, query, resetDb, seedLegacyModules } from './_db.js';

let server, base, company, other, operator, viewer, admin, outsider;

async function request(path = '', data, actor = /^\/(units|parties)(\/|$)/.test(path) ? admin : operator, method = data ? 'POST' : 'GET', target = company) {
  const token = jwt.sign({ user_id: actor, default_company_id: target }, process.env.JWT_SECRET);
  const response = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + token,
    'X-Company-Id': String(target), 'Content-Type': 'application/json' },
  body: data ? JSON.stringify(data) : undefined });
  return { status: response.status, body: await response.json() };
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

const tenant = { role: 'tenant', kind: 'person', first_name: 'Ada', last_name: 'Test' };
let supervisor, lease;
test('prepare a tenancy and reject invalid dates, identities, precision and permissions', async () => {
  delete process.env.RENTAL_ADJUSTMENT_USER_ID;
  supervisor = (await query(`INSERT INTO users(company_id,email,password_hash,role,is_super_admin)
    VALUES ($1,'manager@local.example','x','admin',true) RETURNING id`,[company])).rows[0].id;
  const property_id = (await request('/units', { name: 'Box A', kind: 'garage', shares: [] })).body.saved_id;
  const tenant_id = (await request('/parties', tenant)).body.saved_id;
  const foreign = (await request('/parties', tenant, outsider, 'POST', other)).body.saved_id;
  const owner = (await request('/parties', { ...tenant, role: 'owner' })).body.saved_id;
  lease = { property_id, tenant_id, start_date: '2022-04-23', first_due: '2024-06', monthly_rent: '60,50',
    plates: ['ab 123 xy', 'AB 123 XY'], deposit: '120', keys_given: 1, remotes_given: 2 };
  assert.equal((await request('/contracts',lease)).status,403);
  const grant=(permission,actor=supervisor)=>request('/operators/'+operator,
    {name:'Test',enabled:false,manage_contracts:permission},actor,'PUT');
  assert.equal((await grant(true,operator)).status,403);
  assert.equal((await grant('true')).status,400);
  assert.equal((await grant(true)).status,200);
  const state=(await request()).body;
  assert.equal(state.can_manage_contracts,true);
  assert.equal(state.can_collect,false);
  await query("INSERT INTO rental_operators(company_id,user_id,display_name,manage_contracts) VALUES ($1,$2,'B',true)",[other,outsider]);
  for (const patch of [{ tenant_id: foreign }, { tenant_id: owner }, { start_date: '2024-02-30' },
    { end_date: '2024-05-31' }, { first_due: '2022-03' }, { monthly_rent: '10.005' }, { deposit: -1 },
    { keys_given: -1 }, { remotes_given: 0.1 }, { plates: 'BAD' }]) {
    assert.equal((await request('/contracts', { ...lease, ...patch })).status, 400, JSON.stringify(patch));
  }
  assert.equal((await request('/contracts', lease, viewer)).status,403);
  assert.equal((await request('/contracts', { ...lease, tenant_id: foreign }, outsider,'POST',other)).status,409);
  assert.equal((await query('SELECT * FROM contracts')).rowCount,0);
});

test('one agreement per occupied month even under concurrent submission', async () => {
  const create = () => request('/contracts', lease);
  const responses = await Promise.all([create(),create()]);
  assert.deepEqual(responses.map(r => r.status).sort(),[201,409]);
  const result = responses.find(r => r.status === 201).body;
  const [agreement] = result.contracts;
  assert.equal(result.contracts.length,1);
  assert.equal(agreement.tenant,'Test Ada');
  assert.equal(agreement.first_due,'2024-06-01');
  assert.equal(agreement.monthly_rent,'60.50');
  assert.equal(agreement.deposit,'120.00');
  assert.deepEqual(agreement.plates,['AB 123 XY']);
  assert.equal(agreement.keys_given,1);
  assert.equal(agreement.remotes_given,2);
  assert.equal(agreement.history[0].user_id,operator);
  assert.equal(result.can_adjust_month,false);
  assert.equal((await request('/parties/' + lease.tenant_id, { ...tenant, role:'owner', revision:1 }, admin, 'PUT')).status,409);
  assert.equal((await request('',null,outsider,'GET',other)).body.contracts.length,0);
  assert.equal((await query('SELECT * FROM transactions')).rowCount,0);
});

test('effective rates, privileged exceptions, cancellation, audit trail and concurrency', async () => {
  const { body } = await request('',null,supervisor);
  assert.equal(body.can_adjust_month,true);
  const path = '/contracts/' + body.contracts[0].id;
  const permissions = (manage_contracts) => request('/operators/'+operator,
    {name:'Test',enabled:true,manage_contracts},supervisor,'PUT');
  assert.equal((await permissions(false)).status,200);
  assert.equal((await request()).body.can_collect,true);
  for (const action of ['term','rate','details','exception']) {
    assert.equal((await request(path,{action,revision:1,reason:'Revoked',manage_contracts:true},operator,'PUT')).status,403);
  }
  assert.equal((await permissions(true)).status,200);
  const rate = { revision:1, action:'rate', month:'2027-04', amount:'80', reason:'Nuovo importo' };
  const change = (patch, actor=operator) => request(path,{ ...rate, ...patch },actor,'PUT');
  assert.equal((await request(path,rate,outsider,'PUT',other)).status,404);
  assert.equal((await change({ amount:55 })).status,400);
  assert.equal((await change({ month:'2024-05' })).status,400);
  assert.equal((await change({ reason:' ' })).status,400);
  assert.deepEqual((await Promise.all([change({}),change({})])).map(r => r.status).sort(),[200,409]);
  const special = { revision:2, action:'exception', amount:'0', month:'2027-04' };
  for (const user of [operator,admin,viewer]) assert.equal((await change(special,user)).status,403);
  process.env.RENTAL_ADJUSTMENT_USER_ID = String(operator);
  assert.equal((await change(special,supervisor)).status,403);
  delete process.env.RENTAL_ADJUSTMENT_USER_ID;
  const result = await change(special,supervisor);
  assert.equal(result.status,200);
  const c = result.body.contracts[0];
  assert.equal(c.prices.length,2);
  assert.equal(c.history.length,3);
  assert.equal(c.history[0].user_id,supervisor);
  assert.equal(c.history[0].meta.before,'80.00');
  assert.equal(c.history[0].meta.after,'0.00');
  assert.equal(c.history[1].meta.before,'60.50');
  assert.equal(c.history[1].user_id,operator);
  assert.equal((await change({ ...special,revision:3,remove:true },supervisor)).body.contracts[0].prices.length,1);
  const revised = await change({action:'details', revision:4, keys_given:0, remotes_given:0, deposit:'0'});
  assert.equal(revised.body.contracts[0].deposit,'0.00');
  assert.equal(revised.body.contracts[0].history[0].meta.before.remotes_given,2);
  assert.equal((await change({action:'term',revision:5,end_date:'2027-03-31'})).status,409);
  assert.equal((await change({action:'term',revision:5,end_date:'2027-05-15'})).status,200);
  assert.equal((await request('/contracts',{ ...lease,first_due:'',start_date:'2027-05-16' })).status,409);
  assert.equal((await request('/contracts',{ ...lease,first_due:'',start_date:'2027-06-01' })).status,201);
  assert.equal((await change({action:'term',revision:6,end_date:null})).status,409);
  assert.equal((await query('SELECT * FROM transactions')).rowCount,0);
});

test('garage workflow: delegate, reload, collect, hand over and reconcile without duplicate postings', async () => {
  const permissions = manage_contracts => request('/operators/' + operator,
    { name:'Segreteria', enabled:true, manage_contracts },supervisor,'PUT');
  const { rows:[cash] } = await query("INSERT INTO accounts(company_id,name,type) VALUES ($1,'Cassa garage','cash') RETURNING id",[company]);
  const owner = (await request('/parties',{ ...tenant, role:'owner', last_name:'Garage' },supervisor)).body.saved_id;
  const property_id = (await request('/units',{ name:'Garage di prova', kind:'garage',
    shares:[{party_id:owner,share:100}] },supervisor)).body.saved_id;
  const draft = {property_id, tenant_id:lease.tenant_id, start_date:'2023-12-10', first_due:'2024-01',
    end_date:'2024-02-12', monthly_rent:'60'};
  assert.equal((await permissions(false)).status,200);
  assert.equal((await request('/contracts',draft)).status,403);
  assert.equal((await permissions(true)).status,200);
  const created = await request('/contracts',draft);
  assert.equal(created.status,201);
  const id = created.body.saved_id;
  const path = '/contracts/' + id;
  const change = {action:'rate',revision:1,month:'2024-02',amount:'75,50',reason:'Adeguamento di prova'};
  assert.equal((await request(path,change,operator,'PUT')).status,200);
  const conflict = await request('/contracts',{...draft,start_date:'2024-02-13',end_date:null,first_due:'2024-03'});
  assert.equal(conflict.status,409);
  assert.equal(conflict.body.error_code,'RENTAL_OVERLAP');
  const reload = async actor => (await request('',null,actor)).body;
  const contracts = (await reload(supervisor)).contracts.filter(c=>c.property_id===property_id);
  assert.equal(contracts.length,1);
  assert.equal(contracts[0].first_due,'2024-01-01');
  assert.deepEqual(contracts[0].history.map(h=>h.action),['rental.rate','rental.create']);
  assert.equal(contracts[0].history[0].meta.reason,change.reason);
  assert.equal((await query('SELECT * FROM transactions')).rowCount,0);

  assert.equal((await permissions(false)).status,200);
  const desk = await reload(operator);
  assert.equal(desk.can_collect,true);
  assert.equal(desk.can_manage_contracts,false);
  assert.equal(desk.manage_cash,false);
  assert.equal((await request(path,{...change,revision:2},operator,'PUT')).status,403);
  const payment = {contract_id:id,revision:2,months:['2024-01','2024-02'],method:'cash',
    account_id:cash.id,cents:13550,request_key:randomUUID().replaceAll('-','')};
  assert.equal((await request('/receipts',payment,viewer)).status,403);
  const receipt = await request('/receipts',payment);
  assert.equal(receipt.status,201);
  const receiptId = receipt.body.receipt_id;
  const pending = await request('/handovers',{receipt_ids:[receiptId],cents:payment.cents});
  assert.equal(pending.status,201);
  const batch = pending.body.handovers.find(h=>h.receipt_ids.includes(receiptId));
  const accept = (actor,cents) => request('/handovers/'+batch.id,{action:'received',cents},actor,'PUT');
  assert.equal((await accept(operator,13550)).status,403);
  assert.equal((await accept(supervisor,13500)).status,400);
  assert.equal((await reload(supervisor)).owner_due.length,0);
  assert.equal((await accept(supervisor,13550)).status,200);
  const final = await reload(supervisor);
  assert.equal(final.receipts.find(r=>r.id===receiptId).holder_id,supervisor);
  assert.deepEqual(final.owner_due.map(r=>[r.owner_id,r.cents]),[[owner,13550]]);
  assert.equal((await query('SELECT * FROM transactions')).rowCount,1);
  assert.equal((await query('SELECT balance FROM accounts WHERE id=$1',[cash.id])).rows[0].balance,'135.50');
});

test('existing contracts are preserved and module state is enforced', async () => {
  const {rows:[legacy]} = await query(`INSERT INTO contracts(company_id,property_id,start_date)
    VALUES ($1,$2,'2020-01-01') RETURNING id`,[company,lease.property_id]);
  assert.equal((await request('/contracts/'+legacy.id,{action:'details',revision:1,reason:'X'},supervisor,'PUT')).status,404);
  await query("UPDATE company_modules SET state='read_only' WHERE company_id=$1 AND module_code='real_estate'",[company]);
  assert.equal((await request('/contracts',lease,supervisor)).status,403);
});
