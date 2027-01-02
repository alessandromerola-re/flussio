BEGIN;

-- Existing memberships keep access to all areas enabled by the company.
ALTER TABLE user_companies
  ADD COLUMN IF NOT EXISTS access_scope TEXT NOT NULL DEFAULT 'all'
    CONSTRAINT user_companies_access_scope_check
    CHECK (access_scope IN ('all', 'finance', 'real_estate')
      AND (role <> 'admin' OR access_scope = 'all'));

COMMIT;
