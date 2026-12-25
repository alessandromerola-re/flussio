import test from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import app from '../src/app.js';
import { close, query, resetDb } from './_db.js';

test('manual reset is global, one-time and invalidates earlier sessions', async t=>{
  process.env.JWT_SECRET ||= 'test_reset';
  process.env.RESET_EMAIL_ENABLED='false';
  t.after(close);
  await resetDb({modules:true});
  const {id:company}=(await query("INSERT INTO companies(name) VALUES ('Test') RETURNING id")).rows[0];
  const [admin,user]=(await query(`INSERT INTO users(company_id,email,password_hash,role,is_super_admin)
    VALUES ($1,'admin@test.example','x','admin',true),($1,'operator@test.example','x','operatore',false) RETURNING id`,[company])).rows;
  await query("INSERT INTO user_companies(user_id,company_id,role) VALUES ($1,$3,'admin'),($2,$3,'operatore') ON CONFLICT DO NOTHING",[admin.id,user.id,company]);
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port+'/api';
  const post=async(path,data,token)=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',
    'X-Company-Id':String(company),...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data)});
  const issue=actor=>post('/users/'+user.id+'/reset-password-token',{},jwt.sign({user_id:actor.id,default_company_id:company},process.env.JWT_SECRET));
  assert.equal((await issue(user)).status,403);
  const generate=async()=>{const r=await issue(admin);assert.equal(r.status,200);return (await r.json()).token;};
  const password='Only for testing 175!';
  const reset=token=>post('/auth/reset-password',{token,password});
  const old=await generate(), code=await generate();
  assert.equal((await reset(old)).status,400);
  assert.deepEqual((await Promise.all([reset(code),reset(code)])).map(r=>r.status).sort(),[200,400]);
  const login=await post('/auth/login',{email:'operator@test.example',password,remember:true});
  assert.equal(login.status,200);
  const {token}=await login.json();
  const check=()=>fetch(base+'/rentals/permissions',{headers:{Authorization:'Bearer '+token,'X-Company-Id':String(company)}});
  assert.notEqual((await check()).status,401);
  assert.equal((await reset(await generate())).status,200);
  assert.equal((await check()).status,401);
  assert.equal((await query('SELECT 1 FROM auth_sessions WHERE user_id=$1 AND revoked_at IS NULL',[user.id])).rowCount,0);
});
