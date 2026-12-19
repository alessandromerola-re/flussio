import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { close, query, resetDb, seedLegacyModules } from './_db.js';

let server, base, company, other, operator, viewer, admin, outsider;
const owner = { kind: 'person', role: 'owner', first_name: 'Ada', last_name: 'Test', tax_id: 'AAAAAA00A00A000A' };
const unit = { name: 'Box 12', kind: 'garage', cadastral_code: 'A001', sheet: '4', parcel: '121', subunit: '12', shares: [] };

async function request(path = '', data, actor = operator, method = data ? 'POST' : 'GET', target = company) {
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

test('scoped parties, existing property link, shares, conflict and rollback', async () => {
  const party = await request('/parties', owner);
  assert.equal(party.status, 201);
  const a = party.body.saved_id;
  assert.equal((await request('/parties', owner)).status, 409);
  const b = (await request('/parties', { kind: 'company', role: 'both', business_name: 'Esempio SRL' })).body.saved_id;
  const foreign = await request('/parties', owner, outsider, 'POST', other);
  assert.equal(foreign.status, 201);
  assert.equal((await request()).body.parties.length, 2);
  assert.equal((await request('/parties/' + foreign.body.saved_id, { ...owner, revision: 1 }, operator, 'PUT')).status, 404);
  const shares = [{ party_id: a, share: '62,5' }, { party_id: b, share: '37.5' }];
  const property = (await query("INSERT INTO properties(company_id,name,notes) VALUES ($1,'Existing','keep') RETURNING id", [company])).rows[0].id;
  assert.equal((await request()).body.available[0].id, property);
  const linked = await request('/units', { ...unit, property_id: property, shares });
  assert.equal(linked.status, 201);
  assert.equal(linked.body.available.length, 0);
  assert.equal(linked.body.units[0].name, 'Existing');
  assert.equal(linked.body.units[0].shares[0].share, '62.5000');
  assert.equal((await request('/units', { ...unit, property_id: property })).status, 409);
  assert.equal((await request('/units', { ...unit, subunit: '012' })).status, 409);
  assert.equal((await request('/units', { ...unit, subunit: '14', shares: [{ party_id: foreign.body.saved_id, share: 100 }] })).status, 400);
  assert.equal((await query('SELECT id FROM properties WHERE company_id=$1', [company])).rowCount, 1);
  assert.equal((await request('/parties/' + a, { ...owner, role: 'tenant', revision: 1 }, operator, 'PUT')).status, 409);
  const changed = { ...unit, revision: 1, shares: [{ party_id: a, share: 100 }] };
  const save = () => request('/units/' + property, changed, operator, 'PUT');
  assert.deepEqual((await Promise.all([save(), save()])).map(r => r.status).sort(), [200, 409]);
  assert.equal((await query('SELECT notes FROM properties WHERE id=$1', [property])).rows[0].notes, 'keep');
  const log = (await query("SELECT user_id,meta FROM audit_log WHERE entity_type='rental_unit' AND action='rental.update'")).rows[0];
  assert.equal(log.user_id, operator);
  assert.equal(log.meta.shares.before.length, 2);
  assert.equal(log.meta.shares.after.length, 1);
  assert.equal((await request('/../properties/' + property, null, admin, 'DELETE')).status, 409);
  assert.equal((await request('/units', { ...unit, subunit: '15' })).status, 201);
  assert.equal((await request('', null, outsider, 'GET', other)).body.units.length, 0);
  assert.equal((await request('/units', { ...unit, property_id: property }, outsider, 'POST', other)).status, 404);
});

test('company boundary, viewer and module states enforced on server', async () => {
  assert.equal((await request('', null, viewer)).status, 200);
  assert.equal((await request('/parties', owner, viewer)).status, 403);
  assert.equal((await request('', null, outsider)).status, 403);
  for (const state of ['read_only', 'disabled']) {
    await query("UPDATE company_modules SET state=$2 WHERE company_id=$1 AND module_code='real_estate'", [company, state]);
    assert.equal((await request()).status, state === 'read_only' ? 200 : 403);
    assert.equal((await request('/units', unit, admin)).status, 403);
  }
});
