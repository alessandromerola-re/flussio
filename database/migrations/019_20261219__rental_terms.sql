BEGIN;

-- Leave legacy contracts and accounting contacts untouched. Only contracts
-- with an explicit Locazioni extension can be changed through this module.
CREATE UNIQUE INDEX IF NOT EXISTS rental_contract_key ON contracts(company_id,id,property_id);

CREATE TABLE IF NOT EXISTS rental_terms (
  company_id INTEGER NOT NULL,
  contract_id INTEGER NOT NULL,
  property_id INTEGER NOT NULL,
  tenant_id INTEGER NOT NULL,
  first_due DATE NOT NULL CHECK (EXTRACT(DAY FROM first_due)=1),
  plates TEXT[] NOT NULL DEFAULT '{}',
  keys_given INTEGER NOT NULL DEFAULT 0 CHECK (keys_given BETWEEN 0 AND 999),
  remotes_given INTEGER NOT NULL DEFAULT 0 CHECK (remotes_given BETWEEN 0 AND 999),
  revision INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY(company_id,contract_id),
  FOREIGN KEY(company_id,contract_id,property_id)
    REFERENCES contracts(company_id,id,property_id) ON DELETE CASCADE,
  FOREIGN KEY(company_id,property_id) REFERENCES rental_units(company_id,property_id),
  FOREIGN KEY(company_id,tenant_id) REFERENCES rental_parties(company_id,id)
);
CREATE INDEX IF NOT EXISTS rental_terms_tenant ON rental_terms(company_id,tenant_id);

-- A single month can have both a new baseline and a one-off exception.
CREATE TABLE IF NOT EXISTS rental_prices (
  company_id INTEGER NOT NULL,
  contract_id INTEGER NOT NULL,
  month DATE NOT NULL CHECK (EXTRACT(DAY FROM month)=1),
  kind TEXT NOT NULL CHECK (kind IN ('rate','exception')),
  amount NUMERIC(12,2) NOT NULL CHECK (amount>=0 AND (kind='exception' OR amount>0)),
  PRIMARY KEY(company_id,contract_id,month,kind),
  FOREIGN KEY(company_id,contract_id) REFERENCES rental_terms(company_id,contract_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS rental_contract_audit ON audit_log(company_id,entity_id,id)
  WHERE entity_type='rental_contract';

COMMIT;
