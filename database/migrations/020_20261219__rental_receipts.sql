BEGIN;

-- Operators are authorised separately in each company, never by the client.
CREATE TABLE IF NOT EXISTS rental_operators (
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 100),
  enabled BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY(company_id,user_id)
);

-- One private sequence per company and issue year. Incremented inside the posting transaction.
CREATE TABLE IF NOT EXISTS rental_counters (
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  year INTEGER NOT NULL,
  last_number INTEGER NOT NULL CHECK (last_number > 0),
  PRIMARY KEY(company_id,year)
);

ALTER TABLE transactions ADD COLUMN IF NOT EXISTS rental_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS rental_movement_key ON transactions(company_id,id,rental_code);
CREATE UNIQUE INDEX IF NOT EXISTS rental_account_key ON accounts(company_id,id);

-- Internal custody only. A handover never generates an additional ledger movement.
CREATE TABLE IF NOT EXISTS rental_handovers (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  sender_id INTEGER NOT NULL REFERENCES users(id),
  amount NUMERIC(12,2) NOT NULL CHECK (amount>0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','received','cancelled')),
  prepared_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by INTEGER REFERENCES users(id),
  receipt_ids INTEGER[] NOT NULL CHECK (cardinality(receipt_ids)>0),
  UNIQUE(company_id,sender_id,id),
  CHECK ((status='pending' AND resolved_at IS NULL AND resolved_by IS NULL)
    OR (status<>'pending' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL)),
  CHECK (status<>'received' OR resolved_by<>sender_id)
);

CREATE TABLE IF NOT EXISTS rental_receipts (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL,
  contract_id INTEGER NOT NULL,
  operator_id INTEGER NOT NULL REFERENCES users(id),
  operator_name TEXT NOT NULL,
  handover_id INTEGER,
  FOREIGN KEY(company_id,operator_id,handover_id) REFERENCES rental_handovers(company_id,sender_id,id),
  CHECK (handover_id IS NULL OR method='cash'),
  issued_on DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  issue_year INTEGER NOT NULL CHECK (issue_year = EXTRACT(YEAR FROM issued_on)),
  internal_number INTEGER NOT NULL,
  code TEXT NOT NULL UNIQUE,
  request_key TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','bank')),
  account_id INTEGER NOT NULL,
  movement_id INTEGER NOT NULL UNIQUE,
  amount NUMERIC(12,2) NOT NULL CHECK (amount>0),
  snapshot JSONB NOT NULL,
  UNIQUE(company_id,issue_year,internal_number),
  UNIQUE(company_id,request_key),
  UNIQUE(company_id,contract_id,id),
  FOREIGN KEY(company_id,contract_id) REFERENCES rental_terms(company_id,contract_id),
  FOREIGN KEY(company_id,account_id) REFERENCES accounts(company_id,id),
  FOREIGN KEY(company_id,movement_id,code) REFERENCES transactions(company_id,id,rental_code)
);
CREATE INDEX IF NOT EXISTS rental_receipts_cash ON rental_receipts(company_id,operator_id,id) WHERE method='cash';

-- A payment always covers whole months. The original amount is retained for reprints.
CREATE TABLE IF NOT EXISTS rental_paid_months (
  company_id INTEGER NOT NULL,
  contract_id INTEGER NOT NULL,
  month DATE NOT NULL CHECK (EXTRACT(DAY FROM month)=1),
  receipt_id INTEGER NOT NULL,
  amount NUMERIC(12,2) NOT NULL CHECK (amount>0),
  PRIMARY KEY(company_id,contract_id,month),
  FOREIGN KEY(company_id,contract_id,receipt_id) REFERENCES rental_receipts(company_id,contract_id,id)
);
CREATE INDEX IF NOT EXISTS rental_paid_by_receipt ON rental_paid_months(receipt_id,month);

COMMIT;
