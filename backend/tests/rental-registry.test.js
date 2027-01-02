import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { close, query, resetDb, seedLegacyModules } from './_db.js';

let server, base, company, other, operator, viewer, admin, outsider;
const owner = { kind: 'person', role: 'owner', first_name: 'Ada', last_name: 'Test', tax_id: 'AAAAAA00A00A000A' };
const unit = { name: 'Box 12', kind: 'garage', cadastral_code: 'A001', sheet: '4', parcel: '121', subunit: '12', shares: [] };

async function request(path = '', data, actor = admin, method = data ? 'POST' : 'GET', target = company) {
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
  assert.equal((await request('/parties/' + foreign.body.saved_id, { ...owner, revision: 1 }, admin, 'PUT')).status, 404);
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
  assert.equal((await request('/parties/' + a, { ...owner, role: 'tenant', revision: 1 }, admin, 'PUT')).status, 409);
  const changed = { ...unit, revision: 1, shares: [{ party_id: a, share: 100 }] };
  const save = () => request('/units/' + property, changed, admin, 'PUT');
  assert.deepEqual((await Promise.all([save(), save()])).map(r => r.status).sort(), [200, 409]);
  assert.equal((await query('SELECT notes FROM properties WHERE id=$1', [property])).rows[0].notes, 'keep');
  const log = (await query("SELECT user_id,meta FROM audit_log WHERE entity_type='rental_unit' AND action='rental.update'")).rows[0];
  assert.equal(log.user_id, admin);
  assert.equal(log.meta.shares.before.length, 2);
  assert.equal(log.meta.shares.after.length, 1);
  assert.equal((await request('/../properties/' + property, null, admin, 'DELETE')).status, 409);
  assert.equal((await request('/units', { ...unit, subunit: '15' })).status, 201);
  assert.equal((await request('', null, outsider, 'GET', other)).body.units.length, 0);
  assert.equal((await request('/units', { ...unit, property_id: property }, outsider, 'POST', other)).status, 404);
});

test('explicit shared edits preserve identifiers and reject stale edits atomically', async () => {
  const created = await request('/units', { ...unit, name: 'Test box', address: 'Via Alfa', subunit: '77' });
  assert.equal(created.status, 201);
  const property = created.body.saved_id;
  const path = '/units/' + property;
  const current = created.body.units.find(u => u.property_id === property);
  const property_edit = { previous: { name: current.name, address: current.address }, name: 'Box B/4 n. 12', address: 'Via Beta' };
  const updated = await request(path, { ...current, property_edit }, admin, 'PUT');
  assert.equal(updated.status, 200);
  const latest = updated.body.units.find(u => u.property_id === property);
  assert.equal(latest.external_id, current.external_id);
  assert.equal(latest.name, property_edit.name);
  assert.equal(latest.address, property_edit.address);
  assert.equal((await request(path, { ...latest, property_edit }, admin, 'PUT')).status, 409);
  const otherEdit = { ...latest, revision: 1, property_edit: { previous: property_edit, name: 'Stale' } };
  assert.equal((await request(path, otherEdit, admin, 'PUT')).status, 409);
  assert.equal((await query('SELECT name FROM properties WHERE id=$1', [property])).rows[0].name, property_edit.name);
  assert.equal((await request(path, { ...latest, property_edit }, viewer, 'PUT')).status, 403);
});

test('register reads only the selected company and linked properties and scopes the tenant', async () => {
  const prop = (await request('/units', { ...unit, subunit: '78' })).body.saved_id;
  const person = (await query("INSERT INTO contacts(company_id,name) VALUES ($1,'Test tenant') RETURNING id", [company])).rows[0].id;
  const foreign = (await query("INSERT INTO contacts(company_id,name) VALUES ($1,'Other tenant') RETURNING id", [other])).rows[0].id;
  const unlinked = (await query("INSERT INTO properties(company_id,name) VALUES ($1,'Unlinked') RETURNING id", [company])).rows[0].id;
  await query(`INSERT INTO contracts (company_id,property_id,tenant_contact_id,start_date,monthly_rent)
    VALUES ($1,$2,$3,'2024-06-01',72.25),($1,$2,$4,'2027-01-01',95),
      ($1,$5,$3,'2026-03-01',123),($6,$2,$4,'2026-03-01',124)`,
    [company, prop, person, foreign, unlinked, other]);
  const { body } = await request();
  assert.equal(body.company_name, 'Test A');
  assert.equal(body.contracts.length, 2);
  assert.equal(body.contracts[0].tenant, 'Test tenant');
  assert.equal(body.contracts[0].monthly_rent, '72.25');
  assert.equal(body.contracts[0].start_date, '2024-06-01');
  assert.equal(body.contracts[1].tenant, null);
  assert.equal((await request('', null, outsider, 'GET', other)).body.contracts.length, 0);
});

test('only delegated contact details can change, and stale or revoked requests leave no trace', async () => {
  const boss=(await query(`INSERT INTO users(company_id,email,password_hash,role,is_super_admin)
    VALUES ($1,'boss@local.example','x','admin',true) RETURNING id`,[company])).rows[0].id;
  const grant=edit_contacts=>request('/operators/'+operator,
    {name:'Sportello',enabled:false,edit_contacts},boss,'PUT');
  const current=(await request('/parties',{...owner,last_name:'Contatti',tax_id:'ABCDAB00A00A000A',
    address:'Indirizzo precedente',fiscal_address:'Sede'})).body;
  const id=current.saved_id;
  const update=body=>request('/parties/'+id,{revision:1,phone:'12345',...body},operator,'PUT');
  assert.equal((await update()).status,403);
  const permissions=await grant(true);
  assert.equal(permissions.status,200);
  const state=(await request('',null,operator)).body;
  assert.equal(state.can_collect,false);
  assert.equal(state.can_manage_contracts,false);
  assert.equal(state.can_edit_contacts,true);
  const person=state.parties.find(p=>p.id===id);
  for (const key of ['tax_id','vat_number','fiscal_address','address']) assert.equal(key in person,false);
  for (const patch of [{tax_id:null},{role:'tenant'},{first_name:'Altro'},{fiscal_address:'Altro'}])
    assert.equal((await update(patch)).status,403);
  assert.equal((await request('/units',unit,operator)).status,403);
  assert.equal((await request('/parties',owner,operator)).status,403);
  assert.equal((await update({delivery_address:'Via Prova',email:'prova@example.invalid'})).status,200);
  assert.equal((await update()).status,409);
  await grant(false);
  assert.equal((await update({revision:2,phone:'123'})).status,403);
  const data=(await request()).body.parties.find(p=>p.id===id);
  assert.equal(data.tax_id,'ABCDAB00A00A000A');
  assert.equal(data.address,'Indirizzo precedente');
  assert.equal(data.fiscal_address,'Sede');
  assert.equal(data.phone,'12345');
  const log=(await query(`SELECT meta FROM audit_log WHERE entity_type='rental_party' AND
    action='rental.update' AND entity_id=$1 AND user_id=$2`,[String(id),operator])).rows;
  assert.deepEqual(log.map(r=>r.meta.recapiti.phone),[{before:null,after:'12345'}]);
});

test('two users saving the same contact revision produce one consistent update in both modules', async () => {
  const created = await request('/parties', { kind:'person', role:'tenant', first_name:'Test', last_name:'Concorrenza', phone:'000' });
  assert.equal(created.status, 201);
  const id = created.body.saved_id;
  const { contact_id, revision } = created.body.parties.find(p => p.id === id);
  assert.ok(contact_id);
  const delegate = (await query(`INSERT INTO users(company_id,email,password_hash,role)
    VALUES ($1,'concurrent@local.example','x','operatore') RETURNING id`, [company])).rows[0].id;
  await query(`INSERT INTO rental_operators(company_id,user_id,display_name,enabled,edit_contacts)
    VALUES ($1,$2,'Prova concorrenza',false,true)`, [company,delegate]);
  const actors = [admin, delegate];
  const profiles = await Promise.all(actors.map(user => request('',null,user)));
  assert.equal(profiles[1].body.can_edit_contacts,true);
  for (const profile of profiles) assert.equal(profile.body.parties.find(p => p.id === id).revision, revision);
  const numbers = ['111','222'];
  const results = await Promise.all(actors.map((user,index) =>
    request('/parties/'+id,{ revision, phone:numbers[index] },user,'PUT')));
  assert.deepEqual(results.map(r => r.status).sort(), [200,409]);
  const winner = results.findIndex(r => r.status === 200);
  const party = (await request()).body.parties.find(p => p.id === id);
  const linked = (await request('/../contacts')).body.filter(c => c.id === contact_id);
  assert.equal(party.revision,revision+1);
  assert.equal(party.contact_id,contact_id);
  assert.equal(party.phone,numbers[winner]);
  assert.deepEqual(linked.map(c => c.phone),[numbers[winner]]);
  const audit = await query(`SELECT user_id FROM audit_log WHERE company_id=$1
    AND entity_type='rental_party' AND entity_id=$2 AND action='rental.update'`,[company,String(id)]);
  assert.deepEqual(audit.rows.map(r => r.user_id),[actors[winner]]);
});

test('a linked garage keeps its code and occupancy, circular and cross-company links fail',async()=>{
  const make=async (name,patch={})=>request('/units',{kind:'garage',name,shares:[],...patch});
  const a=(await make('Casa',{kind:'apartment'})).body.saved_id;
  const relation={lane:'Sud',parent_property_id:a,linked_from:'2026-01-01'};
  const b=await make('Box',relation);
  assert.equal(b.status,201);
  const garage=b.body.units.find(u=>u.property_id===b.body.saved_id);
  assert.equal(garage.parent_property_id,a);
  assert.equal(garage.linked_from,relation.linked_from);
  assert.equal(garage.lane,'Sud');
  assert.ok(!b.body.contracts.some(c=>c.property_id===garage.property_id));
  assert.equal((await request('/units/'+a,{kind:'apartment',revision:1,shares:[],...relation,
    parent_property_id:garage.property_id},admin,'PUT')).status,400);
  assert.equal((await request('/units',{name:'Other',kind:'garage',shares:[],...relation},outsider,'POST',other)).status,400);
});

test('all nine rental kinds round-trip and unknown values are refused', async () => {
  const create = kind => request('/units', { name: 'Test ' + kind, kind, shares: [] });
  for (const kind of ['garage', 'parking', 'shop', 'apartment', 'storage', 'villa', 'office', 'land', 'other']) {
    const { status, body } = await create(kind);
    assert.equal(status, 201, kind);
    assert.equal(body.units.find(u => u.property_id === body.saved_id).kind, kind);
  }
  assert.equal((await create('unknown')).status, 400);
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
