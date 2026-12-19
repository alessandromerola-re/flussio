BEGIN;

-- No backfill. Locazioni is enabled per unit by linking an existing property
-- or creating one in the same transaction. Preserve the accounting contact.
CREATE UNIQUE INDEX IF NOT EXISTS rental_property_company_key ON properties(company_id,id);

CREATE TABLE IF NOT EXISTS rental_parties (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('person','company')),
  role TEXT NOT NULL CHECK (role IN ('owner','tenant','both')),
  first_name TEXT, last_name TEXT, business_name TEXT,
  tax_id TEXT, vat_number TEXT, phone TEXT, email TEXT, address TEXT,
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE(company_id,id),
  CHECK ((kind='person' AND first_name IS NOT NULL AND last_name IS NOT NULL AND business_name IS NULL)
    OR (kind='company' AND business_name IS NOT NULL AND first_name IS NULL AND last_name IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS rental_party_tax_key ON rental_parties(company_id,tax_id);
CREATE UNIQUE INDEX IF NOT EXISTS rental_party_vat_key ON rental_parties(company_id,vat_number);

CREATE TABLE IF NOT EXISTS rental_units (
  property_id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('garage','parking','shop','apartment','storage','other')),
  complex TEXT, building TEXT, unit_number TEXT,
  municipality TEXT, cadastral_code TEXT, section TEXT, sheet TEXT, parcel TEXT, subunit TEXT,
  category TEXT, cadastral_income NUMERIC(12,2),
  revision INTEGER NOT NULL DEFAULT 1,
  UNIQUE(company_id,property_id),
  CONSTRAINT rental_unit_property_fk FOREIGN KEY(company_id,property_id)
    REFERENCES properties(company_id,id) ON DELETE NO ACTION,
  CHECK (cadastral_income IS NULL OR cadastral_income >= 0)
);

-- A shared parcel alone is not a unique identifier. Incomplete files are allowed.
CREATE UNIQUE INDEX IF NOT EXISTS rental_cadastral_key
  ON rental_units(company_id,cadastral_code,COALESCE(section,''),sheet,parcel,subunit)
  WHERE cadastral_code IS NOT NULL AND sheet IS NOT NULL AND parcel IS NOT NULL AND subunit IS NOT NULL;

CREATE TABLE IF NOT EXISTS rental_shares (
  company_id INTEGER NOT NULL,
  property_id INTEGER NOT NULL,
  party_id INTEGER NOT NULL,
  share NUMERIC(7,4) NOT NULL CHECK (share > 0 AND share <= 100),
  PRIMARY KEY (company_id,property_id,party_id),
  FOREIGN KEY(company_id,property_id) REFERENCES rental_units(company_id,property_id) ON DELETE CASCADE,
  FOREIGN KEY(company_id,party_id) REFERENCES rental_parties(company_id,id)
);
CREATE INDEX IF NOT EXISTS rental_shares_owner ON rental_shares(company_id,party_id);

COMMIT;
