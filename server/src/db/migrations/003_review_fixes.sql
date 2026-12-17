-- Follow-up tracking for customer inquiries.
ALTER TABLE inquiries ADD COLUMN handled_at timestamptz;
ALTER TABLE inquiries ADD COLUMN handled_by uuid REFERENCES users(id);

-- Stock IDs used the same CL- prefix as purchase references (CL-2048), which got confusing
-- once both reached the same numbers. New listings use STK-0001 style IDs.
ALTER TABLE vehicles ALTER COLUMN stock_id SET DEFAULT ('STK-' || lpad(nextval('vehicle_stock_seq')::text, 4, '0'));

-- A trade-in credit can only be applied to one open purchase at a time.
CREATE UNIQUE INDEX applications_one_open_use_of_trade_in ON applications (linked_trade_in)
  WHERE linked_trade_in IS NOT NULL AND status NOT IN ('cancelled');
