BEGIN;

-- A carry-over is a source of funds, never a numbered receipt. Share only the
-- technical id sequence so old selection payloads can refer to either source.
CREATE TABLE rental_carryovers (
  id integer PRIMARY KEY DEFAULT nextval('rental_receipts_id_seq'),
  company_id integer NOT NULL,
  contract_id integer NOT NULL,
  period text NOT NULL CHECK (period='deposit' OR period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  status text NOT NULL CHECK (status IN ('draft','confirmed','cancelled')),
  version integer NOT NULL CHECK (version>0),
  details jsonb NOT NULL,
  snapshot jsonb NOT NULL,
  operator_id integer REFERENCES users(id),
  operator_name text,
  handover_id integer,
  account_id integer,
  movement_id integer REFERENCES transactions(id),
  method text CHECK (method IN ('cash','bank')),
  amount numeric(12,2) NOT NULL CHECK (amount>=0),
  actor_id integer NOT NULL REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id,id),
  FOREIGN KEY(company_id,contract_id) REFERENCES rental_terms(company_id,contract_id),
  FOREIGN KEY(company_id,account_id) REFERENCES accounts(company_id,id),
  FOREIGN KEY(company_id,operator_id,handover_id) REFERENCES rental_handovers(company_id,sender_id,id),
  CHECK (handover_id IS NULL OR (status='confirmed' AND method='cash')),
  CHECK (status<>'confirmed' OR amount=0 OR
         (operator_id IS NOT NULL AND account_id IS NOT NULL AND method IS NOT NULL))
);
CREATE UNIQUE INDEX rental_carry_period ON rental_carryovers(company_id,contract_id,period) WHERE status<>'cancelled';
CREATE UNIQUE INDEX rental_carry_link ON rental_carryovers(movement_id) WHERE status='confirmed';
CREATE TABLE rental_carry_events (
  company_id integer NOT NULL,
  request_key text NOT NULL,
  carry_id integer NOT NULL,
  version integer NOT NULL,
  actor_id integer NOT NULL REFERENCES users(id),
  request jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id,request_key),
  UNIQUE (company_id,carry_id,version),
  FOREIGN KEY (company_id,carry_id) REFERENCES rental_carryovers(company_id,id)
);

ALTER TABLE rental_outflow_items DROP CONSTRAINT rental_outflow_items_pkey,
  ALTER COLUMN receipt_id DROP NOT NULL,
  ADD COLUMN carry_id integer,
  ADD FOREIGN KEY (company_id,carry_id) REFERENCES rental_carryovers(company_id,id),
  ADD CHECK (num_nonnulls(receipt_id,carry_id)=1),
  ADD UNIQUE(company_id,outflow_id,receipt_id),
  ADD UNIQUE(company_id,outflow_id,carry_id);
CREATE INDEX rental_outflow_by_carry ON rental_outflow_items(company_id,carry_id);

CREATE VIEW rental_funds AS
  SELECT company_id,id,contract_id,code,issued_on,kind,account_id,operator_id,operator_name,
    handover_id,method,movement_id,amount,snapshot,internal_number,false AS carry
  FROM rental_receipts
  UNION ALL
  SELECT company_id,id,contract_id,'SI-'||id,(updated_at AT TIME ZONE 'Europe/Rome')::date,
    CASE WHEN period='deposit' THEN 'deposit' ELSE 'rent' END,account_id,operator_id,operator_name,
    handover_id,method,movement_id,amount,snapshot,NULL,true
  FROM rental_carryovers WHERE status='confirmed' AND amount>0;

COMMIT;
