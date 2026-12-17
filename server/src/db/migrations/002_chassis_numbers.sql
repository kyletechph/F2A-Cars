-- Many used cars in the Philippines (e.g. Japanese imports) carry a chassis number
-- such as NZE141-1234567 instead of a 17-character VIN. Accept either.
ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_vin_check;
ALTER TABLE vehicles ADD CONSTRAINT vehicles_vin_check CHECK (vin ~ '^[A-Z0-9-]{5,20}$');
