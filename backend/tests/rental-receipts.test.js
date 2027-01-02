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
let lease, cash, bank, supervisor, payload, receipt;
test('collection requires an enabled company operator with write access', async () => {
  supervisor = (await query(`INSERT INTO users(company_id,email,password_hash,role,is_super_admin)
    VALUES ($1,'manager@local.example','x','admin',true) RETURNING id`,[company])).rows[0].id;
  [cash,bank] = (await query(`INSERT INTO accounts(company_id,name,type) VALUES
    ($1,'Cassa','cash'),($1,'Banca','bank') RETURNING id`,[company])).rows.map(a=>a.id);
  const property_id = (await request('/units',{name:'Box 19',kind:'garage',shares:[]})).body.saved_id;
  const tenant_id = (await request('/parties',{role:'tenant',kind:'person',first_name:'Ada',last_name:'Test'})).body.saved_id;
  assert.equal((await request('/operators/'+operator,
    {name:'Test',enabled:false,manage_contracts:true},supervisor,'PUT')).status,200);
  const created = await request('/contracts',{property_id,tenant_id,start_date:'2022-01-03',
    first_due:'2024-06',monthly_rent:'60.50',deposit:'200',end_date:'2026-02-15'});
  lease = created.body.saved_id;
  const change = (revision,action,month,amount) => request('/contracts/'+lease,
    {revision,action,month,amount,reason:'Test'},supervisor,'PUT');
  assert.equal((await change(1,'rate','2025-04',80)).status,200);
  assert.equal((await change(2,'exception','2025-05',40)).status,200);
  assert.equal((await change(3,'exception','2025-08',0)).status,200);
  payload = {contract_id:lease,revision:4,method:'cash',account_id:cash,months:['2025-05','2024-06','2025-04'],
    prior_open:['2024-07','2024-08','2024-09','2024-10','2024-11','2024-12','2025-01','2025-02','2025-03'],
    cents:18050,request_key:nonce(),operator_id:admin};
  for (const actor of [operator,admin,viewer]) assert.equal((await request('/receipts',payload,actor)).status,403);
  const allow = (id,actor) => request('/operators/'+id,{name:'Luca Rossi',enabled:true},actor,'PUT');
  assert.equal((await allow(operator,operator)).status,403);
  assert.equal((await allow(outsider,supervisor)).status,404);
  assert.equal((await allow(viewer,supervisor)).status,404);
  const updated = await allow(operator,supervisor);
  assert.equal(updated.status,200);
  assert.equal(updated.body.contracts[0].history.at(-1).operator_name,'Luca Rossi');
  assert.equal((await request()).body.can_collect,true);
  assert.equal((await request()).body.can_manage_contracts,true);
});

test('rejects invalid totals, foreign accounts, duplicates, zero and out of range months', async () => {
  const account_id = (await query("INSERT INTO accounts(company_id,name,type) VALUES ($1,'B','cash') RETURNING id",[other])).rows[0].id;
  for (const patch of [{cents:100},{cents:0},{account_id},{account_id:bank},{revision:3},{months:[]},
    {months:['2024-06','2024-06']},{months:['2024-05']},{months:['2026-03']},{months:['2025-08']},
    {method:'cheque'},{months:['2025-13']},{cents:18050.01}]) {
    const res = await request('/receipts',{...payload,...patch});
    assert.ok([400,409].includes(res.status),JSON.stringify(res));
  }
  assert.equal((await request('/receipts',{...payload,account_id},supervisor,'POST',other)).status,404);
  assert.equal((await query('SELECT * FROM transactions')).rowCount,0);
});

test('skipping earlier years requires the precise current list before posting',async()=>{
  for (const prior_open of [undefined,[],['2025-03'],[...payload.prior_open,'2025-04']]) {
    const result=await request('/receipts',{...payload,prior_open});
    assert.equal(result.status,409);
    assert.equal(result.body.error_code,'RENTAL_PRIOR_OPEN');
  }
  assert.equal((await query('SELECT * FROM transactions')).rowCount,0);
  assert.equal((await query('SELECT * FROM rental_receipts')).rowCount,0);
});

test('concurrent retries post exactly once and keep immutable receipt lines', async () => {
  const send = () => request('/receipts',{...payload,unit_kind:'land'});
  const responses = await Promise.all([send(),send()]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,201]);
  receipt = responses[0].body.receipts[0];
  assert.equal(receipt.id,responses[1].body.receipt_id);
  assert.match(receipt.code,/^\d{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(receipt.operator_id,operator);
  assert.equal(receipt.operator_name,'Luca Rossi');
  assert.equal(receipt.internal_number,1);
  assert.equal(receipt.snapshot.unit_kind,'garage');
  assert.deepEqual(receipt.snapshot.skipped.map(l=>l.month),payload.prior_open);
  const event=(await query("SELECT user_id,meta FROM audit_log WHERE action='rental.collect'")).rows[0];
  assert.equal(event.user_id,operator);
  assert.deepEqual(event.meta.skipped,receipt.snapshot.skipped);
  assert.ok(Date.parse(event.meta.acknowledged_at));
  assert.equal((await request('/receipts',{...payload,prior_open:[]})).status,409);
  assert.equal(receipt.cents,18050);
  assert.deepEqual(receipt.snapshot.lines,[{month:'2024-06',cents:6050},{month:'2025-04',cents:8000},{month:'2025-05',cents:4000}]);
  assert.equal((await request('/receipts',{...payload,request_key:nonce()})).status,409);
  assert.equal((await request('/receipts',{...payload,method:'bank',account_id:bank})).status,409);
  assert.equal((await query("SELECT balance FROM accounts WHERE id=$1",[cash])).rows[0].balance,'180.50');
  assert.equal((await query("SELECT * FROM audit_log WHERE action='rental.collect'")).rowCount,1);
  const {rows:[tx],rowCount} = await query('SELECT * FROM transactions JOIN transaction_accounts ON transaction_id=transactions.id');
  assert.equal(rowCount,1);
  assert.equal(tx.transaction_id,receipt.movement_id);
  assert.equal(tx.rental_code,receipt.code);
  assert.equal(tx.amount_total,'180.50');
  assert.equal(tx.direction,'in');
  assert.deepEqual((await request('',null,outsider,'GET',other)).body.receipts,[]);
});

test('reclassifying a unit leaves the original receipt unchanged on replay', async () => {
  const update = await request('/units/'+receipt.snapshot.property_id,
    {revision:1,kind:'office',shares:[]},admin,'PUT');
  assert.equal(update.status,200);
  const replay = await request('/receipts',payload);
  assert.equal(replay.status,200);
  assert.equal(replay.body.receipt_id,receipt.id);
  assert.deepEqual(replay.body.receipts[0].snapshot,receipt.snapshot);
});

test('cannot edit or remove a posted movement, reprice or shorten paid periods', async () => {
  const url = base;
  base = base.replace('/rentals','/transactions');
  try {
    assert.equal((await request('/'+receipt.movement_id,null,admin,'DELETE')).status,409);
    assert.equal((await request('/'+receipt.movement_id,{date:'2026-01-01',type:'income',amount_total:10,
      accounts:[{account_id:cash,direction:'in',amount:10}]},admin,'PUT')).status,409);
  } finally { base=url; }
  for (const patch of [{action:'exception',month:'2024-06',amount:2},{action:'rate',month:'2025-04',amount:100}]) {
    const r = await request('/contracts/'+lease,{...patch,revision:4,reason:'Test'},supervisor,'PUT');
    assert.equal(r.status,409);
  }
  const bankPayment = {...payload,method:'bank',account_id:bank,months:['2026-02'],cents:8000,
    prior_open:[...payload.prior_open,'2025-06','2025-07','2025-09','2025-10','2025-11','2025-12','2026-01']};
  const calls = await Promise.all([1,2].map(()=>request('/receipts',{...bankPayment,request_key:nonce()},supervisor)));
  assert.deepEqual(calls.map(r=>r.status).sort(),[201,409]);
  assert.equal(calls.find(r=>r.status===201).body.receipts[0].snapshot.unit_kind,'office');
  assert.equal((await request('/contracts/'+lease,{action:'term',revision:4,end_date:'2026-01-31',reason:'Test'},supervisor,'PUT')).status,409);
  assert.equal((await query('SELECT balance FROM accounts WHERE id=$1',[cash])).rows[0].balance,'180.50');
  assert.equal((await query('SELECT balance FROM accounts WHERE id=$1',[bank])).rows[0].balance,'80.00');
  assert.equal((await request()).body.receipts[0].internal_number,2);
});

test('partial handovers reserve only selected cash and never post income twice', async () => {
  const extra = await request('/receipts',{...payload,months:['2024-08'],prior_open:['2024-07'],cents:6050,request_key:nonce()});
  const second=extra.body.receipt_id;
  const bankId=extra.body.receipts.find(r=>r.method==='bank').id;
  const prepare=(ids,cents,actor=operator)=>request('/handovers',{receipt_ids:ids,cents},actor);
  const resolve=(id,actor,cents,action='received')=>request('/handovers/'+id,{action,cents},actor,'PUT');
  assert.equal((await prepare([bankId],8000)).status,409);
  assert.equal((await prepare([receipt.id,receipt.id],36100)).status,409);
  assert.equal((await prepare([receipt.id],18050,supervisor)).status,403);
  const calls=await Promise.all([prepare([receipt.id],18050),prepare([receipt.id],18050)]);
  assert.deepEqual(calls.map(r=>r.status).sort(),[201,409]);
  const reg=calls.find(r=>r.status===201).body;
  const batch=reg.handovers[0];
  assert.equal(batch.status,'pending');
  assert.equal(reg.receipts.find(r=>r.id===second).handover_id,null);
  assert.equal((await resolve(batch.id,operator,18050)).status,403);
  assert.equal((await resolve(batch.id,admin,18050)).status,403);
  assert.equal((await resolve(batch.id,supervisor,19050)).status,400);
  const accepted=await resolve(batch.id,supervisor,18050);
  assert.equal(accepted.body.handovers[0].resolved_by,supervisor);
  assert.equal(accepted.body.handovers[0].status,'received');
  assert.equal(accepted.body.handovers[0].resolved_name,'Manager');
  assert.equal((await resolve(batch.id,supervisor,18050)).status,409);
  assert.equal((await prepare([receipt.id],18050)).status,409);
  const next=await prepare([second],6050);
  assert.equal((await resolve(next.body.handovers[0].id,operator,6050,'cancelled')).status,200);
  assert.equal((await prepare([second],6050)).status,201);
  assert.equal((await query("SELECT balance FROM accounts WHERE id=$1",[cash])).rows[0].balance,'241.00');
  assert.equal((await query('SELECT * FROM transactions')).rowCount,3);
  assert.equal((await request('',null,outsider,'GET',other)).body.handovers.length,0);
});

test('failed posting rolls everything back and read-only state blocks collection', async () => {
  const extra = {...payload,months:['2024-07'],prior_open:[],cents:6050,request_key:nonce()};
  await query("ALTER TABLE rental_paid_months ADD CONSTRAINT simulate_failure CHECK (month <> '2024-07-01')");
  try { assert.equal((await request('/receipts',extra)).status,500); }
  finally { await query('ALTER TABLE rental_paid_months DROP CONSTRAINT simulate_failure'); }
  assert.equal((await query('SELECT last_number FROM rental_counters')).rows[0].last_number,3);
  assert.equal((await query('SELECT count(*)::int AS n FROM transactions')).rows[0].n,3);
  assert.equal((await query("SELECT balance FROM accounts WHERE id=$1",[cash])).rows[0].balance,'241.00');
  await query("UPDATE company_modules SET state='read_only' WHERE company_id=$1 AND module_code='real_estate'",[company]);
  assert.equal((await request('/receipts',extra)).status,403);
  assert.equal((await request('/operators/'+operator,{name:'X',enabled:false},supervisor,'PUT')).status,403);
});
