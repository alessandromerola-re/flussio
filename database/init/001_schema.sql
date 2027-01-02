BEGIN;

-- Tables

CREATE TABLE companies (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  is_super_admin BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE user_companies (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'viewer', 'operatore')),
  access_scope TEXT NOT NULL DEFAULT 'all'
    CONSTRAINT user_companies_access_scope_check
    CHECK (access_scope IN ('all', 'finance', 'real_estate')
      AND (role <> 'admin' OR access_scope = 'all')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, company_id)
);

CREATE TABLE accounts (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  external_id TEXT,
  type TEXT NOT NULL,
  opening_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE categories (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  external_id TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('income', 'expense')),
  parent_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  color TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE contacts (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  external_id TEXT,
  email TEXT,
  phone TEXT,
  default_category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE properties (
  address TEXT,
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  external_id TEXT NOT NULL,
  notes TEXT,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION assign_property_external_id()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  base_code TEXT;
  candidate_code TEXT;
  suffix INTEGER;
BEGIN
  IF NEW.external_id IS NULL OR BTRIM(NEW.external_id) = '' THEN
    base_code := 'IMM-' || LPAD(
      NEW.id::text,
      GREATEST(6, LENGTH(NEW.id::text)),
      '0'
    );
    candidate_code := base_code;
    suffix := 0;

    WHILE EXISTS (
      SELECT 1
      FROM properties
      WHERE company_id = NEW.company_id
        AND external_id = candidate_code
    ) LOOP
      suffix := suffix + 1;
      candidate_code := base_code || '-' || suffix::text;
    END LOOP;

    NEW.external_id := candidate_code;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_properties_external_id
BEFORE INSERT ON properties
FOR EACH ROW
EXECUTE FUNCTION assign_property_external_id();

CREATE TABLE jobs (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  title TEXT NOT NULL,
  code TEXT,
  notes TEXT,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_closed BOOLEAN NOT NULL DEFAULT false,
  budget NUMERIC(12, 2),
  expected_revenue_cents BIGINT CHECK (expected_revenue_cents IS NULL OR expected_revenue_cents >= 0),
  expected_cost_cents BIGINT CHECK (expected_cost_cents IS NULL OR expected_cost_cents >= 0),
  start_date DATE,
  end_date DATE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE recurring_templates (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  external_id TEXT,
  frequency TEXT NOT NULL CHECK (frequency IN ('weekly', 'monthly', 'yearly')),
  interval INTEGER NOT NULL DEFAULT 1,
  start_date DATE,
  end_date DATE,
  next_run_at TIMESTAMP NOT NULL,
  last_run_at TIMESTAMP,
  is_active BOOLEAN NOT NULL DEFAULT true,
  amount NUMERIC(12, 2) NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('income', 'expense')),
  account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
  notes TEXT,
  weekly_anchor_dow INTEGER,
  yearly_anchor_mm INTEGER,
  yearly_anchor_dd INTEGER,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE transactions (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('income', 'expense', 'transfer')),
  amount_total NUMERIC(12, 2) NOT NULL,
  external_id TEXT,
  description TEXT,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  job_id INTEGER REFERENCES jobs(id) ON DELETE SET NULL,
  recurring_template_id INTEGER REFERENCES recurring_templates(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE transaction_accounts (
  id SERIAL PRIMARY KEY,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('in', 'out')),
  amount NUMERIC(12, 2) NOT NULL
);

CREATE TABLE attachments (
  id SERIAL PRIMARY KEY,
  transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT,
  size INTEGER NOT NULL DEFAULT 0,
  storage_path TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE recurring_runs (
  id SERIAL PRIMARY KEY,
  template_id INTEGER NOT NULL REFERENCES recurring_templates(id) ON DELETE CASCADE,
  cycle_key TEXT NOT NULL,
  run_at TIMESTAMP NOT NULL,
  run_type TEXT NOT NULL CHECK (run_type IN ('auto', 'manual')),
  generated_movement_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  UNIQUE (template_id, cycle_key)
);

CREATE TABLE audit_log (
  id SERIAL PRIMARY KEY,
  company_id INTEGER REFERENCES companies(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  meta JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE password_reset_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE auth_sessions (
  id BIGSERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  remember BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE contracts (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  tenant_contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  start_date DATE,
  end_date DATE,
  monthly_rent NUMERIC(12, 2),
  deposit NUMERIC(12, 2),
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE saved_reports (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  spec_json JSONB NOT NULL,
  created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_shared BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX idx_accounts_company ON accounts(company_id);
CREATE INDEX idx_categories_company ON categories(company_id);
CREATE INDEX idx_contacts_company ON contacts(company_id);
CREATE INDEX idx_properties_company ON properties(company_id);
CREATE INDEX idx_jobs_company ON jobs(company_id);
CREATE INDEX idx_jobs_active ON jobs(company_id, is_active);
CREATE INDEX idx_jobs_company_active ON jobs(company_id, is_active, is_closed);
CREATE UNIQUE INDEX idx_jobs_company_code_unique ON jobs(company_id, code) WHERE code IS NOT NULL;
CREATE INDEX idx_transactions_company ON transactions(company_id);
CREATE INDEX idx_transactions_job ON transactions(company_id, job_id);
CREATE INDEX idx_transactions_company_job_date ON transactions(company_id, job_id, date);
CREATE INDEX idx_transaction_accounts_transaction ON transaction_accounts(transaction_id);
CREATE INDEX idx_recurring_templates_due ON recurring_templates(is_active, next_run_at);
CREATE INDEX idx_recurring_templates_account ON recurring_templates(company_id, account_id);
CREATE INDEX idx_recurring_runs_template_cycle ON recurring_runs(template_id, cycle_key);
CREATE INDEX idx_audit_company_created ON audit_log(company_id, created_at DESC);
CREATE INDEX idx_password_reset_user ON password_reset_tokens(user_id, created_at DESC);
CREATE INDEX idx_auth_sessions_user_active ON auth_sessions(user_id, expires_at) WHERE revoked_at IS NULL;
CREATE INDEX idx_auth_sessions_expiry ON auth_sessions(expires_at);
CREATE INDEX idx_user_companies_company ON user_companies(company_id);
CREATE INDEX idx_user_companies_user ON user_companies(user_id);
CREATE UNIQUE INDEX idx_accounts_company_external_id ON accounts(company_id, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX idx_categories_company_external_id ON categories(company_id, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX idx_contacts_company_external_id ON contacts(company_id, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX idx_properties_company_external_id ON properties(company_id, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX idx_recurring_templates_company_external_id ON recurring_templates(company_id, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX idx_transactions_company_external_id ON transactions(company_id, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX idx_contracts_company_property ON contracts(company_id, property_id);
CREATE INDEX idx_saved_reports_company ON saved_reports(company_id);
CREATE INDEX idx_saved_reports_company_shared ON saved_reports(company_id, is_shared);
CREATE INDEX idx_saved_reports_company_created_by ON saved_reports(company_id, created_by_user_id);

COMMIT;
