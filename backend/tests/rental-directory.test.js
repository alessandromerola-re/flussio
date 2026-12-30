import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { close, query, resetDb, seedLegacyModules } from './_db.js';

let server, base, company, other, operator, viewer, admin, outsider;

async function request(path = '', data, actor = admin, method = data ? 'POST' : 'GET', target = company) {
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

const tenant={kind:'person',role:'tenant',first_name:'Ada',last_name:'Rossi'};
const legacy=async last_name=>(await query(`INSERT INTO rental_parties
  (company_id,kind,role,first_name,last_name) VALUES($1,'person','tenant','Ada',$2) RETURNING id`,
[company,last_name])).rows[0].id;

test('active ledger records are proposed, never matched by name or across companies',async()=>{
  const existing=(await request('/../contacts',{name:'Rossi Ada',phone:'123'})).body;
  const foreign=await request('/../contacts',{name:'Rossi Ada'},outsider,'POST',other);
  assert.equal((await request('/parties',tenant)).status,409);
  const options=(await request()).body.directory_choices;
  assert.deepEqual(options.map(c=>c.id),[existing.id]);
  assert.equal((await request('',null,operator)).body.directory_choices,undefined);
  const directory={action:'link',id:existing.id,version:options[0].version};
  assert.equal((await request('/parties',{...tenant,directory:{...directory,id:foreign.body.id}})).status,404);
  assert.equal((await request('/parties',{...tenant,directory:{...directory,version:'0'}})).status,409);
  const created=await request('/parties',{...tenant,role:'both',phone:'123',directory});
  assert.equal(created.status,201);
  const id=created.body.saved_id;
  assert.equal(created.body.parties[0].contact_id,existing.id);
  assert.equal((await request('/parties',{...tenant,directory})).status,409);
  const changed=await request('/parties/'+id,{revision:1,phone:'456'},admin,'PUT');
  assert.equal(changed.status,200);
  const list=(await request('/../contacts')).body;
  assert.equal(list.length,1);
  assert.equal(list[0].phone,'456');
  assert.equal(list[0].rental_party_id,id);
  assert.equal((await request('/../contacts/'+existing.id,{name:'Altro'},operator,'PUT')).status,409);
  assert.equal((await request('/../contacts/'+existing.id,null,admin,'DELETE')).status,409);
  const separate=await request('/parties',{...tenant,directory:{action:'create'}});
  assert.notEqual(separate.body.parties.find(p=>p.id===separate.body.saved_id).contact_id,existing.id);
  assert.equal((await request('/../contacts',null,outsider,'GET',other)).body[0].phone,null);
});

test('legacy 140 EUR remains immutable and searchable after explicit link, undo and relink',async()=>{
  const boss=(await query(`INSERT INTO users(company_id,email,password_hash,role,is_super_admin)
    VALUES ($1,'boss@local.example','x','admin',true) RETURNING id`,[company])).rows[0].id;
  const property_id=(await request('/units',{kind:'garage',name:'Box 021',shares:[]})).body.saved_id;
  const tenant_id=await legacy('Storico');
  const account_id=(await query("INSERT INTO accounts(company_id,name,type) VALUES ($1,'Test','cash') RETURNING id",[company])).rows[0].id;
  const contract=await request('/contracts',{property_id,tenant_id,start_date:'2026-02-01',monthly_rent:70},boss);
  assert.equal(contract.status,201);
  const contract_id=contract.body.saved_id;
  const collect=async (months,cents)=>request('/receipts',{contract_id,revision:1,method:'cash',account_id,months,
    cents,request_key:randomBytes(16).toString('hex')},boss);
  const original=await collect(['2026-02','2026-03'],14000);
  assert.equal(original.status,201);
  const snapshot=async ()=>(await query(`SELECT t.*,r.snapshot FROM transactions t JOIN rental_receipts r
    ON t.id=r.movement_id WHERE t.company_id=$1`,[company])).rows;
  const rows=await snapshot();
  assert.equal(rows[0].contact_id,null);
  const decide=(revision,directory)=>request('/parties/'+tenant_id,{revision,directory},admin,'PUT');
  const linked=await decide(1,{action:'create'});
  const contact=linked.body.parties.find(p=>p.id===tenant_id).contact_id;
  assert.ok(contact);
  const movements=async()=> (await request('/../transactions?contact_id='+contact)).body;
  const filtered=await movements();
  assert.equal(filtered.length,1);
  assert.equal(filtered[0].contact_id,contact);
  assert.equal(filtered[0].amount_total,'140.00');
  assert.deepEqual(await snapshot(),rows);
  assert.equal((await decide(1,{action:'create'})).status,409);
  const detached=await decide(2,{action:'detach',id:contact});
  assert.deepEqual(await movements(),[]);
  const choice=detached.body.directory_choices.find(c=>c.id===contact);
  assert.equal((await decide(3,{action:'link',id:contact,version:choice.version})).status,200);
  assert.deepEqual(await snapshot(),rows);
  assert.equal((await collect(['2026-04'],7000)).status,201);
  const all=await movements();
  assert.equal(all.length,2);
  assert.equal(all.reduce((sum,t)=>sum+Number(t.amount_total),0),210);
  assert.equal((await snapshot()).filter(t=>t.contact_id===contact).length,1);
  assert.equal((await decide(4,{action:'detach',id:contact})).status,409);
});

test('legacy reversals follow the original tenant in filters, pagination, search and both CSV exports',async()=>{
  const boss=(await query(`INSERT INTO users(company_id,email,password_hash,role,is_super_admin)
    VALUES ($1,'directory-d@local.example','x','admin',true) RETURNING id`,[company])).rows[0].id;
  const property_id=(await request('/units',{kind:'garage',name:'Box 72D',shares:[]})).body.saved_id;
  const tenant_id=await legacy('Storico D');
  const account_id=(await query("INSERT INTO accounts(company_id,name,type) VALUES ($1,'Test D','cash') RETURNING id",[company])).rows[0].id;
  const contract=await request('/contracts',{property_id,tenant_id,start_date:'2026-01-01',monthly_rent:70},boss);
  assert.equal(contract.status,201);
  const nonce=()=>randomBytes(16).toString('hex');
  const receipt=async months=>{
    const cents=months.length*7000;
    const r=await request('/receipts',{contract_id:contract.body.saved_id,revision:1,method:'cash',
      account_id,months,cents,request_key:nonce()},boss);
    assert.equal(r.status,201,JSON.stringify(r.body.error_code));
    return {receipt_id:r.body.receipt_id,cents};
  };
  for(let i=0;i<5;i++){
    const source=await receipt(i===0 ? ['2026-01','2026-02'] : ['2026-01']);
    assert.equal((await request('/outflows',{...source,kind:'reverse',reason:'Test',request_key:nonce()},boss)).status,201);
  }
  await receipt(['2026-01','2026-02']);
  await receipt(['2026-03','2026-04']);
  const rows=async()=> (await query('SELECT * FROM transactions WHERE company_id=$1 AND property_id=$2 ORDER BY id',
    [company,property_id])).rows;
  const original=await rows();
  assert.equal(original.length,12);
  assert.ok(original.every(x=>x.contact_id===null));
  const person=(await request('/../contacts',{name:'Directory D'})).body;
  const opts=(await request()).body.directory_choices.find(c=>c.id===person.id);
  const decide=(revision,directory)=>request('/parties/'+tenant_id,{revision,directory},admin,'PUT');
  assert.equal((await decide(1,{action:'link',id:person.id,version:opts.version})).status,200);
  const get=async path=>fetch(base+'/../'+path,{headers:{Authorization:'Bearer '+jwt.sign(
    {user_id:boss,default_company_id:company},process.env.JWT_SECRET),'X-Company-Id':String(company)}});
  const filter='contact_id='+person.id;
  const result=await get('transactions?'+filter+'&limit=3');
  assert.equal(result.headers.get('x-total-count'),'12');
  assert.equal((await result.json()).length,3);
  const found=(await request('/../transactions?'+filter)).body;
  assert.equal(found.length,12);
  assert.equal(found.filter(x=>x.type==='expense').length,5);
  assert.equal(found.reduce((v,x)=>v+(x.type==='expense'?-1:1)*Math.abs(Number(x.amount_total)),0),280);
  assert.ok(found.every(x=>x.contact_name===person.name && x.contact_id===person.id));
  assert.deepEqual((await request('/../transactions?q=Directory%20D')).body.map(x=>x.id),found.map(x=>x.id));
  assert.equal((await request('/../transactions?missing_contact=1&property_id='+property_id)).body.length,0);
  assert.deepEqual((await request('/../transactions?'+filter,null,outsider,'GET',other)).body,[]);
  for(const [path,value] of [['transactions/export?'+filter,person.name],['export/transactions.csv',person.external_id]]){
    const res=await get(path);
    assert.equal(res.status,200);
    assert.equal((await res.text()).split('\n').filter(line=>line.includes(value)).length,12);
  }
  const directory=(await request('/directory')).body;
  assert.ok(directory.parties.some(p=>p.id===tenant_id && p.contact_id===person.id));
  assert.ok(directory.units.some(u=>u.property_id===property_id));
  assert.ok(directory.contracts.some(c=>c.tenant_id===tenant_id));
  assert.ok(directory.parties.every(p=>!('tax_id' in p) && !('fiscal_address' in p)));
  assert.deepEqual((await request('/directory',null,outsider,'GET',other)).body.parties,[]);
  assert.equal((await decide(2,{action:'detach',id:person.id})).status,200);
  assert.deepEqual((await request('/../transactions?'+filter)).body,[]);
  assert.deepEqual(await rows(),original);
});

test('a contracts delegate adds a tenant role without editing the owner or duplicating the contact',async()=>{
  const existing=await request('/parties',{...tenant,last_name:'Bianchi',role:'owner',tax_id:'ABCDAB00A00A000A'});
  const id=existing.body.saved_id;
  const before=existing.body.parties.find(p=>p.id===id);
  const promote=(more={})=>request('/parties/'+id,{revision:1,add_tenant:true,...more},operator,'PUT');
  assert.equal((await promote()).status,403);
  await query("INSERT INTO rental_operators(company_id,user_id,display_name,manage_contracts) VALUES ($1,$2,'Prova',true)",[company,operator]);
  assert.equal((await promote({tax_id:null})).status,403);
  assert.equal((await promote()).status,200);
  const after=(await request()).body.parties.find(p=>p.id===id);
  assert.equal(after.role,'both');
  assert.equal(after.tax_id,before.tax_id);
  assert.equal(after.contact_id,before.contact_id);
});

test('linked identity cannot be overwritten by CSV or from a read-only module',async()=>{
  const created=await request('/parties',{...tenant,last_name:'Riservato',phone:'111'});
  const id=created.body.saved_id;
  const person=created.body.parties.find(p=>p.id===id);
  const contact=(await request('/../contacts')).body.find(c=>c.id===person.contact_id);
  const file='external_id,name,email,phone,is_active\n'+contact.external_id+',Altro,,222,true';
  const form=new FormData();
  form.append('file',new Blob([file],{type:'text/csv'}),'contacts.csv');
  const token=jwt.sign({user_id:admin,default_company_id:company},process.env.JWT_SECRET);
  const response=await fetch(base+'/../import/contacts',{method:'POST',headers:{
    Authorization:'Bearer '+token,'X-Company-Id':String(company)},body:form});
  const result=await response.json();
  assert.equal(result.updated,0);
  assert.equal(result.error_rows[0].message,'RENTAL_LINKED');
  await query("UPDATE company_modules SET state='read_only' WHERE module_code='real_estate' AND company_id=$1",[company]);
  assert.equal((await request('/parties/'+id,{revision:1,phone:'222'},admin,'PUT')).status,403);
  assert.equal((await request('/../contacts/'+contact.id,{name:contact.name,phone:'222'},admin,'PUT')).status,409);
  assert.equal((await request('/../contacts')).body.find(c=>c.id===contact.id).phone,'111');
});
