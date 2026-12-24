BEGIN;

-- Separate from permission to collect cash. Existing grants are not widened.
ALTER TABLE rental_operators
  ADD COLUMN IF NOT EXISTS manage_contracts BOOLEAN NOT NULL DEFAULT false;

COMMIT;
