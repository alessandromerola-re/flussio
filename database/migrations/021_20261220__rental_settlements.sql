BEGIN;

-- Old assignments are the opening balance of the ownership history.
CREATE TABLE IF NOT EXISTS rental_ownership (
  company_id integer NOT NULL,
  property_id integer NOT NULL,
  valid_from date NOT NULL CHECK (extract(day FROM valid_from)=1),
  shares jsonb NOT NULL CHECK (jsonb_typeof(shares)='array'),
  PRIMARY KEY(company_id,property_id,valid_from),
  FOREIGN KEY(company_id,property_id) REFERENCES rental_units(company_id,property_id)
);

INSERT INTO rental_ownership(company_id,property_id,valid_from,shares)
SELECT company_id,property_id,'1900-01-01',
       jsonb_agg(jsonb_build_object('party_id',party_id,'share',share::text) ORDER BY party_id)
FROM rental_shares s
WHERE NOT EXISTS (SELECT 1 FROM rental_ownership h WHERE h.company_id=s.company_id AND h.property_id=s.property_id)
GROUP BY company_id,property_id ON CONFLICT DO NOTHING;

ALTER TABLE rental_receipts ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'rent'
  CHECK (kind IN ('rent','deposit'));
CREATE UNIQUE INDEX IF NOT EXISTS rental_company_receipt ON rental_receipts(company_id,id);

-- Keep a fixed net amount per receipt even after later refunds and payouts.
ALTER TABLE rental_handovers ADD COLUMN IF NOT EXISTS net_lines jsonb;
UPDATE rental_handovers h SET net_lines=(
  SELECT jsonb_object_agg(r.id, (r.amount*100)::bigint) FROM rental_receipts r
  WHERE r.company_id=h.company_id AND r.id=ANY(h.receipt_ids)
) WHERE net_lines IS NULL;

CREATE TABLE IF NOT EXISTS rental_outflows (
  id serial PRIMARY KEY,
  company_id integer NOT NULL,
  kind text NOT NULL CHECK(kind IN ('reverse','refund','expense','payout')),
  actor_id integer NOT NULL REFERENCES users(id),
  actor_name text NOT NULL,
  owner_id integer,
  owner_name text,
  reason text NOT NULL,
  code text NOT NULL UNIQUE,
  issued_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  amount numeric(12,2) NOT NULL CHECK(amount>0),
  request_key text NOT NULL,
  request_body jsonb NOT NULL,
  account_id integer NOT NULL,
  movement_id integer NOT NULL UNIQUE,
  UNIQUE(company_id,id),
  UNIQUE(company_id,request_key),
  CHECK ((kind='payout')=(owner_id IS NOT NULL)),
  FOREIGN KEY(company_id,owner_id) REFERENCES rental_parties(company_id,id),
  FOREIGN KEY(company_id,account_id) REFERENCES accounts(company_id,id),
  FOREIGN KEY(company_id,movement_id,code) REFERENCES transactions(company_id,id,rental_code)
);
CREATE TABLE IF NOT EXISTS rental_outflow_items (
  company_id integer NOT NULL,
  outflow_id integer NOT NULL,
  receipt_id integer NOT NULL,
  amount numeric(12,2) NOT NULL CHECK(amount>0),
  detail jsonb NOT NULL,
  PRIMARY KEY(company_id,outflow_id,receipt_id),
  FOREIGN KEY(company_id,outflow_id) REFERENCES rental_outflows(company_id,id),
  FOREIGN KEY(company_id,receipt_id) REFERENCES rental_receipts(company_id,id)
);
CREATE INDEX IF NOT EXISTS rental_outflow_by_receipt ON rental_outflow_items(company_id,receipt_id);

COMMIT;
