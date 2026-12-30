BEGIN;

-- No match by name, no change to posted movements or previously issued receipts.
CREATE UNIQUE INDEX IF NOT EXISTS rental_contact_company_key ON contacts(company_id,id);
ALTER TABLE rental_parties
  ADD COLUMN contact_id INTEGER,
  ADD COLUMN delivery_address TEXT,
  ADD COLUMN fiscal_address TEXT,
  ADD CONSTRAINT rental_contact_once UNIQUE(company_id,contact_id),
  ADD CONSTRAINT rental_contact_fk FOREIGN KEY(company_id,contact_id)
    REFERENCES contacts(company_id,id) ON DELETE NO ACTION;

-- Existing building values may denote a lane. Never guess which from a legacy label.
ALTER TABLE rental_units
  ADD COLUMN lane TEXT,
  ADD COLUMN parent_property_id INTEGER,
  ADD COLUMN linked_from DATE,
  ADD CONSTRAINT rental_parent_fk FOREIGN KEY(company_id,parent_property_id)
    REFERENCES rental_units(company_id,property_id) ON DELETE NO ACTION,
  ADD CONSTRAINT rental_parent_check CHECK
    (parent_property_id IS DISTINCT FROM property_id AND
     (parent_property_id IS NULL) = (linked_from IS NULL));

-- These are titles, not payout weights. Legacy shares retain their existing meaning.
CREATE TABLE rental_rights (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL,
  property_id INTEGER NOT NULL,
  party_id INTEGER NOT NULL,
  title TEXT NOT NULL CHECK (title IN ('full','bare','usufruct')),
  share NUMERIC(7,4) NOT NULL CHECK (share > 0 AND share <= 100),
  valid_from DATE NOT NULL,
  valid_until DATE CHECK (valid_until >= valid_from),
  FOREIGN KEY(company_id,property_id) REFERENCES rental_units(company_id,property_id),
  FOREIGN KEY(company_id,party_id) REFERENCES rental_parties(company_id,id),
  UNIQUE(company_id,property_id,party_id,title,valid_from)
);

ALTER TABLE rental_operators ADD COLUMN edit_contacts BOOLEAN NOT NULL DEFAULT false;

COMMIT;
