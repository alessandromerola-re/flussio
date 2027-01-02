import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import app from '../src/app.js';
import { close, query, resetDb } from './_db.js';

let server;
let baseUrl;
let companyAId;
let companyBId;
let targetUserId;
let adminToken;
let superAdminToken;
let targetToken;

const requestJson = async (path, options = {}) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  return {
    status: response.status,
    body: response.status === 204 ? null : await response.json(),
  };
};

const login = async (email) => {
  const response = await requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'flussio123' }),
  });
  assert.equal(response.status, 200);
  return response.body.token;
};

const companyHeaders = (token, companyId) => ({
  Authorization: `Bearer ${token}`,
  'X-Company-Id': String(companyId),
});

test.before(async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_secret';
  await resetDb();

  const passwordHash = await bcrypt.hash('flussio123', 10);
  const companies = await query(
    `INSERT INTO companies (name)
     VALUES ('Azienda A'), ('Azienda B')
     RETURNING id
    `
  );
  [companyAId, companyBId] = companies.rows.map((row) => row.id);

  const superAdmin = await query(
    `INSERT INTO users (company_id, email, password_hash, is_super_admin)
     VALUES ($1, 'super@flussio.local', $2, true)
     RETURNING id`,
    [companyAId, passwordHash]
  );
  const companyAdmin = await query(
    `INSERT INTO users (company_id, email, password_hash)
     VALUES ($1, 'admin-a@flussio.local', $2)
     RETURNING id`,
    [companyAId, passwordHash]
  );
  const targetUser = await query(
    `INSERT INTO users (company_id, email, password_hash)
     VALUES ($1, 'target@flussio.local', $2)
     RETURNING id`,
    [companyAId, passwordHash]
  );
  targetUserId = targetUser.rows[0].id;

  await query(
    `INSERT INTO user_companies (user_id, company_id, role, is_active)
     VALUES
       ($1, $3, 'admin', true),
       ($2, $3, 'editor', true),
       ($2, $4, 'admin', true)`,
    [companyAdmin.rows[0].id, targetUserId, companyAId, companyBId]
  );

  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  adminToken = await login('admin-a@flussio.local');
  superAdminToken = await login('super@flussio.local');
  targetToken = await login('target@flussio.local');
});

test.after(async () => {
  if (server) {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
  await close();
});

test('company admin sees only the membership of the active company', async () => {
  const response = await requestJson(`/api/users/${targetUserId}`, {
    headers: companyHeaders(adminToken, companyAId),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.memberships.map((membership) => membership.company_id), [companyAId]);
});

test('company admin membership payload updates role without touching other companies', async () => {
  const response = await requestJson(`/api/users/${targetUserId}`, {
    method: 'PUT',
    headers: companyHeaders(adminToken, companyAId),
    body: JSON.stringify({
      memberships: [{ company_id: companyAId, role: 'operatore', is_active: false }],
    }),
  });
  assert.equal(response.status, 200);

  const memberships = await query(
    'SELECT company_id, role, is_active FROM user_companies WHERE user_id = $1 ORDER BY company_id',
    [targetUserId]
  );
  assert.deepEqual(memberships.rows, [
    { company_id: companyAId, role: 'operatore', is_active: false },
    { company_id: companyBId, role: 'admin', is_active: true },
  ]);
});

test('inactive membership cannot use the legacy primary-company fallback', async () => {
  const response = await requestJson('/api/accounts', {
    headers: companyHeaders(targetToken, companyAId),
  });
  assert.equal(response.status, 403);
});

test('company admin cannot change global state or another company membership', async () => {
  const globalResponse = await requestJson(`/api/users/${targetUserId}`, {
    method: 'PUT',
    headers: companyHeaders(adminToken, companyAId),
    body: JSON.stringify({ is_active: false }),
  });
  assert.equal(globalResponse.status, 403);

  const crossCompanyResponse = await requestJson(`/api/users/${targetUserId}`, {
    method: 'PUT',
    headers: companyHeaders(adminToken, companyAId),
    body: JSON.stringify({
      memberships: [{ company_id: companyBId, role: 'viewer', is_active: false }],
    }),
  });
  assert.equal(crossCompanyResponse.status, 403);

  const user = await query('SELECT is_active FROM users WHERE id = $1', [targetUserId]);
  const companyBMembership = await query(
    'SELECT role, is_active FROM user_companies WHERE user_id = $1 AND company_id = $2',
    [targetUserId, companyBId]
  );
  assert.equal(user.rows[0].is_active, true);
  assert.deepEqual(companyBMembership.rows[0], { role: 'admin', is_active: true });
});

test('company admin creates the requested company role instead of viewer fallback', async () => {
  const response = await requestJson('/api/users', {
    method: 'POST',
    headers: companyHeaders(adminToken, companyAId),
    body: JSON.stringify({
      email: 'editor-a@flussio.local',
      password: 'flussio123',
      memberships: [{ company_id: companyAId, role: 'editor', is_active: true }],
    }),
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.role, 'editor');
});

test('superadmin can change global state and manage multiple memberships', async () => {
  const response = await requestJson(`/api/users/${targetUserId}`, {
    method: 'PUT',
    headers: companyHeaders(superAdminToken, companyAId),
    body: JSON.stringify({
      is_active: false,
      memberships: [
        { company_id: companyAId, role: 'viewer', is_active: true },
        { company_id: companyBId, role: 'editor', is_active: true },
      ],
    }),
  });
  assert.equal(response.status, 200);
  assert.equal(response.body.is_active, false);
  assert.deepEqual(
    response.body.memberships.map(({ company_id, role, is_active }) => ({ company_id, role, is_active })),
    [
      { company_id: companyAId, role: 'viewer', is_active: true },
      { company_id: companyBId, role: 'editor', is_active: true },
    ]
  );

  const staleTokenResponse = await requestJson('/api/accounts', {
    headers: companyHeaders(targetToken, companyBId),
  });
  assert.equal(staleTokenResponse.status, 401);
});

test('areas are independent per company and partial edits preserve existing restrictions', async () => {
  const headers = companyHeaders(superAdminToken, companyAId);
  const local = companyHeaders(adminToken, companyAId);
  const email = 'scope@flussio.local';
  const created = await requestJson('/api/users', {
    method: 'POST', headers,
    body: JSON.stringify({ email, password: 'flussio123', memberships: [
      { company_id: companyAId, role: 'operatore', access_scope: 'real_estate' },
      { company_id: companyBId, role: 'viewer', access_scope: 'finance' },
    ] }),
  });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.memberships.map(m => m.access_scope), ['real_estate', 'finance']);
  const session = await requestJson('/api/auth/login', {
    method: 'POST', body: JSON.stringify({ email, password: 'flussio123' }),
  });
  assert.equal(session.status, 200);
  assert.deepEqual(session.body.companies.map(c => [c.id, c.access_scope]), [
    [companyAId, 'real_estate'], [companyBId, 'finance'],
  ]);
  const path = '/api/users/' + created.body.id;
  const put = (actor, body) => requestJson(path, { method: 'PUT', headers: actor, body: JSON.stringify(body) });
  const list = await requestJson('/api/users', { headers: local });
  assert.equal(list.body.find(row => row.email === email).access_scope, 'real_estate');
  const detail = await requestJson(path, { headers: local });
  assert.deepEqual(detail.body.memberships.map(m => m.access_scope), ['real_estate']);

  const disabled = await put(local, { membership_active: false });
  assert.equal(disabled.body.access_scope, 'real_estate');
  assert.deepEqual(disabled.body.memberships.map(m => m.company_id), [companyAId]);
  const legacy = await put(headers, { memberships: [
    { company_id: companyAId, role: 'editor' },
    { company_id: companyBId, role: 'viewer' },
  ] });
  assert.deepEqual(legacy.body.memberships.map(m => [m.access_scope, m.is_active]), [
    ['real_estate', false], ['finance', true],
  ]);
  const existing = await requestJson('/api/users', {
    method: 'POST', headers: local, body: JSON.stringify({ email, role: 'operatore' }),
  });
  assert.equal(existing.status, 201);
  assert.deepEqual(existing.body.memberships.map(m => [m.access_scope, m.is_active]), [['real_estate', false]]);
  const changed = await put(local, { memberships: [
    { company_id: companyAId, role: 'operatore', access_scope: 'all' },
  ] });
  assert.equal(changed.body.access_scope, 'all');
  const audit = await query(
    "SELECT meta FROM audit_log WHERE entity_type='users' AND entity_id=$1 AND action='update' ORDER BY id DESC LIMIT 1",
    [String(created.body.id)]
  );
  assert.deepEqual(audit.rows[0].meta.memberships.map(m => [m.company_id, m.access_scope]), [[companyAId, 'all']]);
  assert.equal((await put(local, { memberships: [
    { company_id: companyBId, role: 'viewer', access_scope: 'all' },
  ] })).status, 403);
  const after = await requestJson(path, { headers });
  assert.deepEqual(after.body.memberships.map(m => m.access_scope), ['all', 'finance']);
});

test('invalid scopes and restrictions on administrative accounts are rejected', async () => {
  const headers = companyHeaders(superAdminToken, companyAId);
  const create = (email, role, access_scope) => requestJson('/api/users', {
    method: 'POST', headers, body: JSON.stringify({ email, password: 'flussio123', memberships: [
      { company_id: companyAId, role, access_scope },
    ] }),
  });
  for (const scope of ['unknown', '', null, false, ['all']]) {
    assert.equal((await create('invalid@flussio.local', 'viewer', scope)).status, 400);
  }
  assert.equal((await create('admin-a@flussio.local', 'admin', 'finance')).status, 400);
  assert.equal((await create('super@flussio.local', 'viewer', 'real_estate')).status, 400);
  const account = await create('promoted@flussio.local', 'viewer', 'finance');
  const put = body => requestJson('/api/users/' + account.body.id, {
    method: 'PUT', headers, body: JSON.stringify(body),
  });
  assert.equal((await put({ access_scope: null })).status, 400);
  assert.equal((await put({ role: 'admin' })).body.access_scope, 'all');
  assert.equal((await put({ access_scope: 'real_estate' })).status, 400);
  await assert.rejects(query("UPDATE user_companies SET access_scope='finance' WHERE user_id=$1", [account.body.id]),
    { code: '23514' });
});

test('revoking the only membership cannot reactivate legacy company access', async () => {
  const headers = companyHeaders(adminToken, companyAId);
  const email = 'last-scope@flussio.local';
  const created = await requestJson('/api/users', {
    method: 'POST', headers, body: JSON.stringify({ email, password: 'flussio123', role: 'operatore', access_scope: 'finance' }),
  });
  assert.equal(created.status, 201);
  const signedIn = companyHeaders(await login(email), companyAId);
  const path = '/api/users/' + created.body.id;
  const revoked = await requestJson(path, {
    method: 'PUT', headers, body: JSON.stringify({ membership_active: false }),
  });
  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.membership_active, false);
  assert.equal(revoked.body.access_scope, 'finance');
  const empty = await requestJson(path, {
    method: 'PUT', headers: companyHeaders(superAdminToken, companyAId), body: JSON.stringify({ memberships: [] }),
  });
  assert.equal(empty.status, 400);
  assert.equal((await requestJson('/api/accounts', { headers: signedIn })).status, 403);
  const rows = await query('SELECT is_active, access_scope FROM user_companies WHERE user_id=$1', [created.body.id]);
  assert.deepEqual(rows.rows, [{ is_active: false, access_scope: 'finance' }]);
});
