import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { query, close } from './_db.js';
import { runMigrations, stripOuterTransaction } from '../src/db/migrate.js';

const resetSchema = async () => {
  await query('DROP SCHEMA public CASCADE;');
  await query('CREATE SCHEMA public;');
};

test.after(async () => {
  await close();
});

test('stripOuterTransaction lets the runner own the migration transaction', () => {
  assert.equal(
    stripOuterTransaction('BEGIN;\nCREATE TABLE example (id INTEGER);\nCOMMIT;\n'),
    'CREATE TABLE example (id INTEGER);'
  );
  assert.equal(
    stripOuterTransaction('CREATE TABLE example (id INTEGER);'),
    'CREATE TABLE example (id INTEGER);'
  );
});

test('fresh installation executes migrations not declared as folded', async () => {
  await resetSchema();
  await runMigrations();

  const tableResult = await query("SELECT to_regclass('public.saved_reports') AS table_name");
  assert.equal(tableResult.rows[0].table_name, 'saved_reports');
  const authSessionsResult = await query("SELECT to_regclass('public.auth_sessions') AS table_name");
  assert.equal(authSessionsResult.rows[0].table_name, 'auth_sessions');
  const moduleTables = await query("SELECT to_regclass('public.company_modules') AS registry, to_regclass('public.company_module_events') AS events");
  assert.equal(moduleTables.rows[0].registry, 'company_modules');
  assert.equal(moduleTables.rows[0].events, 'company_module_events');
  const addressColumn = await query("SELECT column_name FROM information_schema.columns WHERE table_name='properties' AND column_name='address'");
  assert.equal(addressColumn.rows[0]?.column_name, 'address');

  const migrationResult = await query(
    `SELECT filename, note
     FROM schema_migrations
     WHERE filename IN (
       '000_20260327__baseline_full_schema.sql',
       '006_20260220__saved_reports.sql',
       '010_20260825__repair_saved_reports.sql',
       '011_20260825__recurring_template_account.sql',
       '012_20260825__auth_sessions.sql',
       '012_20260831__prepare_property_codes.sql',
       '013_20260831__property_codes.sql',
       '014_20260831__collision_safe_property_codes.sql'
     )
     ORDER BY filename`
  );

  assert.deepEqual(migrationResult.rows, [
    { filename: '000_20260327__baseline_full_schema.sql', note: 'executed' },
    { filename: '006_20260220__saved_reports.sql', note: 'executed' },
    { filename: '010_20260825__repair_saved_reports.sql', note: 'executed' },
    { filename: '011_20260825__recurring_template_account.sql', note: 'executed' },
    { filename: '012_20260825__auth_sessions.sql', note: 'executed' },
    { filename: '012_20260831__prepare_property_codes.sql', note: 'executed' },
    { filename: '013_20260831__property_codes.sql', note: 'executed' },
    { filename: '014_20260831__collision_safe_property_codes.sql', note: 'executed' },
  ]);

  await query("INSERT INTO companies (name) VALUES ('Property code test')");
  const propertyResult = await query(
    `INSERT INTO properties (company_id, name)
     VALUES ((SELECT id FROM companies WHERE name = 'Property code test'), 'Immobile test')
     RETURNING external_id`
  );
  assert.match(propertyResult.rows[0].external_id, /^IMM-\d{6}$/);

  const foldedResult = await query(
    `SELECT note
     FROM schema_migrations
     WHERE filename = '009_20260324__jobs_expected_revenue_cost_cents.sql'`
  );
  assert.equal(foldedResult.rows[0].note, 'folded_into_baseline');
});

test('repair migration restores saved_reports on an affected v1.2.0 schema', async () => {
  await resetSchema();
  await runMigrations();
  await query('DROP TABLE saved_reports;');
  await query("DELETE FROM schema_migrations WHERE filename = '010_20260825__repair_saved_reports.sql'");

  await runMigrations();

  const tableResult = await query("SELECT to_regclass('public.saved_reports') AS table_name");
  assert.equal(tableResult.rows[0].table_name, 'saved_reports');

  const repairResult = await query(
    `SELECT note
     FROM schema_migrations
     WHERE filename = '010_20260825__repair_saved_reports.sql'`
  );
  assert.equal(repairResult.rows[0].note, 'executed');
});

test('property code migrations survive occupied primary and fallback codes', async () => {
  await resetSchema();
  await runMigrations();

  await query('DROP TRIGGER IF EXISTS trg_properties_external_id ON properties');
  await query('DROP FUNCTION IF EXISTS assign_property_external_id()');
  await query('ALTER TABLE properties ALTER COLUMN external_id DROP NOT NULL');
  await query(
    `DELETE FROM schema_migrations
     WHERE filename IN (
       '012_20260831__prepare_property_codes.sql',
       '013_20260831__property_codes.sql',
       '014_20260831__collision_safe_property_codes.sql'
     )`
  );

  const companyResult = await query(
    "INSERT INTO companies (name) VALUES ('Property collision test') RETURNING id"
  );
  const companyId = companyResult.rows[0].id;
  const targetResult = await query(
    `INSERT INTO properties (company_id, name, external_id)
     VALUES ($1, 'Target senza codice', NULL)
     RETURNING id`,
    [companyId]
  );
  const targetId = targetResult.rows[0].id;
  const targetBaseCode = `IMM-${String(targetId).padStart(6, '0')}`;

  const blockerResult = await query(
    `INSERT INTO properties (company_id, name, external_id)
     VALUES
       ($1, 'Blocco codice base', $2),
       ($1, 'Blocco vecchio fallback', $3)
     RETURNING id, external_id`,
    [companyId, targetBaseCode, `IMM-AUTO-${companyId}-${targetId}`]
  );
  const baseBlockerId = blockerResult.rows.find((row) => row.external_id === targetBaseCode).id;
  const fallbackBlockerId = blockerResult.rows.find(
    (row) => row.external_id === `IMM-AUTO-${companyId}-${targetId}`
  ).id;

  await runMigrations();

  const migratedTarget = await query(
    'SELECT external_id FROM properties WHERE id = $1',
    [targetId]
  );
  assert.equal(migratedTarget.rows[0].external_id, `${targetBaseCode}-1`);

  const sequenceResult = await query('SELECT last_value FROM properties_id_seq');
  const nextId = Number(sequenceResult.rows[0].last_value) + 1;
  const nextBaseCode = `IMM-${String(nextId).padStart(6, '0')}`;
  await query(
    `UPDATE properties
     SET external_id = CASE id WHEN $2 THEN $4 ELSE $5 END
     WHERE company_id = $1 AND id IN ($2, $3)`,
    [companyId, baseBlockerId, fallbackBlockerId, nextBaseCode, `${nextBaseCode}-1`]
  );

  const generatedResult = await query(
    `INSERT INTO properties (company_id, name)
     VALUES ($1, 'Nuovo immobile con collisioni')
     RETURNING id, external_id`,
    [companyId]
  );
  assert.equal(generatedResult.rows[0].id, nextId);
  assert.equal(generatedResult.rows[0].external_id, `${nextBaseCode}-2`);
});

test('upgrading existing memberships preserves delegations without granting statements', async () => {
  await resetSchema();
  await runMigrations();
  // Recreate the two pre-IMM 7.3 tables in the disposable test schema.
  await query("ALTER TABLE user_companies DROP COLUMN access_scope");
  await query("ALTER TABLE rental_operators DROP COLUMN view_statements");
  await query("DELETE FROM schema_migrations WHERE filename LIKE '026_%' OR filename LIKE '027_%'");
  const company = (await query("INSERT INTO companies(name) VALUES ('Upgrade') RETURNING id")).rows[0].id;
  const user = (await query("INSERT INTO users(company_id,email,password_hash,role) VALUES ($1,'operator@example.invalid','unused','operatore') RETURNING id", [company])).rows[0].id;
  await query("INSERT INTO user_companies(user_id,company_id,role) VALUES ($1,$2,'operatore')", [user, company]);
  await query("INSERT INTO rental_operators(user_id,company_id,display_name,enabled) VALUES ($1,$2,'Test',true)", [user, company]);
  await runMigrations();
  await runMigrations();
  const result = await query(`SELECT m.access_scope,o.enabled,o.view_statements FROM user_companies m
    JOIN rental_operators o USING (company_id,user_id) WHERE m.company_id=$1 AND m.user_id=$2`, [company,user]);
  assert.deepEqual(result.rows, [{ access_scope: 'all', enabled: true, view_statements: false }]);
});

test('unit kind upgrade keeps existing classifications, including other, and a closed set of values', async () => {
  await resetSchema();
  await runMigrations();
  await query(`ALTER TABLE rental_units DROP CONSTRAINT rental_units_kind_check,
    ADD CONSTRAINT rental_units_kind_check CHECK (kind IN ('garage','parking','shop','apartment','storage','other'))`);
  await query("DELETE FROM schema_migrations WHERE filename LIKE '028_%'");
  await query(`WITH company AS (INSERT INTO companies(name) VALUES ('Upgrade') RETURNING id),
      property AS (INSERT INTO properties(company_id,name) SELECT id, 'Villa' FROM company RETURNING company_id,id)
    INSERT INTO rental_units(company_id,property_id,kind) SELECT company_id,id,'other' FROM property`);
  const before = (await query('SELECT * FROM rental_units')).rows;
  await runMigrations();
  assert.deepEqual((await query('SELECT * FROM rental_units')).rows, before);
  for (const kind of ['villa','office','land']) await query('UPDATE rental_units SET kind=$1',[kind]);
  await assert.rejects(query("UPDATE rental_units SET kind='unknown'"), { code: '23514' });
});

test('production checker covers every migration and rejects incomplete rental schemas', async () => {
  const sql = await readFile(new URL('../../deploy/production/check_schema.sql', import.meta.url), 'utf8');
  const files = await readdir(new URL('../migrations/', import.meta.url));
  for (const file of files.filter(name => name.endsWith('.sql'))) {
    assert.ok(sql.includes("('" + file + "')"), 'Missing production check for ' + file);
  }
  await resetSchema();
  await runMigrations();
  await query(sql);

  await query("DELETE FROM schema_migrations WHERE filename LIKE '019_%' OR filename LIKE '023_%'");
  await assert.rejects(query(sql), /Missing required migrations: 019_.*023_/);
  await query('ALTER TABLE rental_operators DROP COLUMN manage_contracts');
  await assert.rejects(query(sql), /Missing required columns: rental_operators[.]manage_contracts/);
  await query('ALTER TABLE rental_carry_events RENAME TO missing_events');
  await assert.rejects(query(sql), /Missing required tables: rental_carry_events/);
});
