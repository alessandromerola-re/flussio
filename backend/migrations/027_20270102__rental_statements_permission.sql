BEGIN;

-- A report reader cannot release funds. No existing delegation implies this one.
ALTER TABLE rental_operators
  ADD COLUMN IF NOT EXISTS view_statements BOOLEAN NOT NULL DEFAULT false;

COMMIT;
