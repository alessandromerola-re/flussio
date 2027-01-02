DO $$
DECLARE
  missing_migrations TEXT[];
  missing_tables TEXT[];
  missing_columns TEXT[];
BEGIN
  SELECT ARRAY_AGG(expected.name ORDER BY expected.name)
  INTO missing_tables
  FROM (
    VALUES
      ('accounts'),
      ('attachments'),
      ('auth_sessions'),
      ('audit_log'),
      ('categories'),
      ('companies'),
      ('contacts'),
      ('contracts'),
      ('jobs'),
      ('password_reset_tokens'),
      ('properties'),
      ('recurring_runs'),
      ('recurring_templates'),
      ('company_module_events'),
      ('company_modules'),
      ('rental_carry_events'),
      ('rental_carryovers'),
      ('rental_counters'),
      ('rental_handovers'),
      ('rental_openings'),
      ('rental_operators'),
      ('rental_outflow_items'),
      ('rental_outflows'),
      ('rental_ownership'),
      ('rental_paid_months'),
      ('rental_parties'),
      ('rental_prices'),
      ('rental_receipts'),
      ('rental_rights'),
      ('rental_shares'),
      ('rental_terms'),
      ('rental_units'),
      ('saved_reports'),
      ('schema_migrations'),
      ('transaction_accounts'),
      ('transactions'),
      ('user_companies'),
      ('users')
  ) AS expected(name)
  WHERE to_regclass('public.' || expected.name) IS NULL;

  IF missing_tables IS NOT NULL THEN
    RAISE EXCEPTION 'Missing required tables: %', array_to_string(missing_tables, ', ');
  END IF;

  SELECT ARRAY_AGG(expected.table_name || '.' || expected.column_name ORDER BY expected.table_name, expected.column_name)
  INTO missing_columns
  FROM (
    VALUES
      ('accounts', 'opening_balance'),
      ('attachments', 'original_name'),
      ('attachments', 'storage_path'),
      ('companies', 'modules_version'),
      ('company_modules', 'state'),
      ('company_module_events', 'operation_id'),
      ('properties', 'external_id'),
      ('properties', 'address'),
      ('transactions', 'rental_code'),
      ('rental_units', 'property_id'),
      ('rental_terms', 'contract_id'),
      ('rental_receipts', 'code'),
      ('rental_receipts', 'kind'),
      ('rental_handovers', 'net_lines'),
      ('rental_paid_months', 'opening_version'),
      ('rental_outflow_items', 'carry_id'),
      ('rental_operators', 'manage_contracts'),
      ('rental_operators', 'edit_contacts'),
      ('rental_operators', 'view_statements'),
      ('user_companies', 'access_scope'),
      ('rental_parties', 'contact_id'),
      ('rental_parties', 'delivery_address'),
      ('rental_parties', 'fiscal_address'),
      ('rental_units', 'lane'),
      ('rental_units', 'parent_property_id'),
      ('rental_units', 'linked_from'),
      ('rental_rights', 'title'),
      ('jobs', 'code'),
      ('jobs', 'expected_cost_cents'),
      ('jobs', 'expected_revenue_cents'),
      ('jobs', 'title'),
      ('recurring_templates', 'account_id'),
      ('transactions', 'job_id'),
      ('transactions', 'recurring_template_id'),
      ('users', 'is_active'),
      ('users', 'is_super_admin'),
      ('users', 'role')
  ) AS expected(table_name, column_name)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns actual
    WHERE actual.table_schema = 'public'
      AND actual.table_name = expected.table_name
      AND actual.column_name = expected.column_name
  );

  IF missing_columns IS NOT NULL THEN
    RAISE EXCEPTION 'Missing required columns: %', array_to_string(missing_columns, ', ');
  END IF;

  -- Folded and adopted migrations are recorded by the runner too.
  SELECT ARRAY_AGG(expected.filename ORDER BY expected.filename)
  INTO missing_migrations
  FROM (
    VALUES
      ('000_20260327__baseline_full_schema.sql'),
      ('001_20241020__add_property_contact.sql'),
      ('002_20260215__opening_balance_and_recalc.sql'),
      ('002_jobs_and_transactions_job_id.sql'),
      ('003_20260215__hash_dev_seed_password.sql'),
      ('003_optional_migrate_properties_to_jobs.sql'),
      ('004_20260216__attachments_metadata.sql'),
      ('005_20260216__extend_jobs_and_reports_index.sql'),
      ('006_20260216__recurring_templates_and_runs.sql'),
      ('006_20260220__saved_reports.sql'),
      ('007_20260216__roles_audit_and_scaffolding.sql'),
      ('007_20260225__user_companies_and_super_admin.sql'),
      ('008_20260226__external_ids_for_csv_import_export.sql'),
      ('009_20260324__jobs_expected_revenue_cost_cents.sql'),
      ('010_20260825__repair_saved_reports.sql'),
      ('011_20260825__recurring_template_account.sql'),
      ('012_20260825__auth_sessions.sql'),
      ('012_20260831__prepare_property_codes.sql'),
      ('013_20260831__property_codes.sql'),
      ('014_20260831__collision_safe_property_codes.sql'),
      ('015_20260906__property_address.sql'),
      ('016_20260929__company_module_registry.sql'),
      ('017_20260930__activate_company_modules.sql'),
      ('018_20261219__rental_registry.sql'),
      ('019_20261219__rental_terms.sql'),
      ('020_20261219__rental_receipts.sql'),
      ('021_20261220__rental_settlements.sql'),
      ('022_20261221__rental_openings.sql'),
      ('023_20261222__rental_carryovers.sql'),
      ('024_20261224__rental_contract_permission.sql'),
      ('025_20261230__rental_directory.sql'),
      ('026_20270102__company_access_scope.sql'),
      ('027_20270102__rental_statements_permission.sql'),
      ('028_20270102__rental_unit_kinds.sql')
  ) AS expected(filename)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.schema_migrations actual
    WHERE actual.filename = expected.filename
  );

  IF missing_migrations IS NOT NULL THEN
    RAISE EXCEPTION 'Missing required migrations: %', array_to_string(missing_migrations, ', ');
  END IF;
END $$;

SELECT 'accounts' AS table_name, COUNT(*) AS rows FROM accounts
UNION ALL SELECT 'auth_sessions', COUNT(*) FROM auth_sessions
UNION ALL SELECT 'attachments', COUNT(*) FROM attachments
UNION ALL SELECT 'categories', COUNT(*) FROM categories
UNION ALL SELECT 'companies', COUNT(*) FROM companies
UNION ALL SELECT 'contacts', COUNT(*) FROM contacts
UNION ALL SELECT 'jobs', COUNT(*) FROM jobs
UNION ALL SELECT 'properties', COUNT(*) FROM properties
UNION ALL SELECT 'saved_reports', COUNT(*) FROM saved_reports
UNION ALL SELECT 'transactions', COUNT(*) FROM transactions
UNION ALL SELECT 'user_companies', COUNT(*) FROM user_companies
UNION ALL SELECT 'users', COUNT(*) FROM users
ORDER BY table_name;

SELECT filename, executed_at, note
FROM schema_migrations
ORDER BY filename;
