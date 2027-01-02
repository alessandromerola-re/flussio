BEGIN;

-- Keep existing assignments, including 'other'. Only extend the accepted values.
ALTER TABLE rental_units
  DROP CONSTRAINT rental_units_kind_check,
  ADD CONSTRAINT rental_units_kind_check CHECK (
    kind IN ('garage','parking','shop','apartment','storage','villa','office','land','other')
  );

COMMIT;
