BEGIN;

-- Each version is immutable. A draft can reserve months but never creates a receipt.
CREATE TABLE rental_openings (
  company_id INTEGER NOT NULL,
  contract_id INTEGER NOT NULL,
  version INTEGER NOT NULL CHECK (version > 0),
  contract_revision INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','confirmed','cancelled')),
  cutoff DATE NOT NULL CHECK (extract(day FROM cutoff)=1),
  entries JSONB NOT NULL CHECK (jsonb_typeof(entries)='object'),
  actor_id INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reason TEXT,
  request_key TEXT NOT NULL,
  request JSONB NOT NULL,
  PRIMARY KEY(company_id,contract_id,version),
  UNIQUE(company_id,request_key),
  FOREIGN KEY(company_id,contract_id) REFERENCES rental_terms(company_id,contract_id)
);

-- Keep the existing primary key (company, contract, month) for BOTH origins.
ALTER TABLE rental_paid_months
  ALTER COLUMN receipt_id DROP NOT NULL,
  ADD COLUMN opening_version INTEGER,
  ADD CONSTRAINT rental_month_origin CHECK (num_nonnulls(receipt_id,opening_version)=1),
  ADD FOREIGN KEY(company_id,contract_id,opening_version)
    REFERENCES rental_openings(company_id,contract_id,version);

COMMIT;
