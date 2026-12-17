-- F2A Cars · initial schema
-- Core tables: users, vehicles, applications, audit_logs (append-only).
-- Supporting tables back the workflows those four drive.

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role   AS ENUM ('customer', 'inventory_manager', 'appraisal_reviewer', 'administrator');
CREATE TYPE user_status AS ENUM ('active', 'invited', 'suspended');

CREATE TABLE users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           citext NOT NULL UNIQUE,
  password_hash   text,
  first_name      text NOT NULL,
  last_name       text NOT NULL,
  phone           text,
  address         jsonb,
  role            user_role   NOT NULL DEFAULT 'customer',
  status          user_status NOT NULL DEFAULT 'active',
  mfa_secret      text,
  mfa_enabled     boolean NOT NULL DEFAULT false,
  marketing_opt_in boolean NOT NULL DEFAULT false,
  last_active_at  timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    text NOT NULL UNIQUE,
  stage         text NOT NULL CHECK (stage IN ('mfa_pending', 'mfa_enrollment', 'full')),
  ip            text,
  user_agent    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  verified_at   timestamptz,
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz,
  mfa_attempts  int NOT NULL DEFAULT 0
);
CREATE INDEX sessions_user_idx ON sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE password_resets (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE staff_invitations (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash    text NOT NULL UNIQUE,
  role          user_role NOT NULL CHECK (role <> 'customer'),
  note          text,
  invited_by    uuid NOT NULL REFERENCES users(id),
  expires_at    timestamptz NOT NULL,
  accepted_at   timestamptz,
  cancelled_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TYPE vehicle_status AS ENUM ('draft', 'inspection', 'live', 'reserved', 'sold', 'archived');

CREATE SEQUENCE vehicle_stock_seq START 140;

CREATE TABLE vehicles (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stock_id                text NOT NULL UNIQUE DEFAULT ('CL-' || lpad(nextval('vehicle_stock_seq')::text, 4, '0')),
  vin                     text NOT NULL UNIQUE CHECK (vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  make                    text NOT NULL,
  model                   text NOT NULL,
  year                    int  NOT NULL CHECK (year BETWEEN 1980 AND 2100),
  trim                    text,
  mileage                 int  NOT NULL CHECK (mileage >= 0),
  exterior_color          text,
  body_type               text,
  fuel                    text,
  engine                  text,
  transmission            text,
  drivetrain              text,
  price_cents             bigint CHECK (price_cents >= 0),
  acquisition_cost_cents  bigint CHECK (acquisition_cost_cents >= 0),
  description             text,
  photos                  jsonb NOT NULL DEFAULT '[]'::jsonb,
  features                jsonb NOT NULL DEFAULT '[]'::jsonb,
  status                  vehicle_status NOT NULL DEFAULT 'draft',
  inspection_passed       boolean NOT NULL DEFAULT false,
  certified               boolean NOT NULL DEFAULT true,
  published_at            timestamptz,
  created_by              uuid REFERENCES users(id),
  version                 int NOT NULL DEFAULT 1,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vehicles_status_idx ON vehicles (status);
CREATE INDEX vehicles_search_idx ON vehicles USING gin (to_tsvector('simple', make || ' ' || model || ' ' || coalesce(trim, '') || ' ' || stock_id || ' ' || vin));

CREATE TABLE saved_vehicles (
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vehicle_id  uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, vehicle_id)
);

-- Purchase applications and trade-in appraisals share one table; `kind` decides the state machine.
CREATE SEQUENCE purchase_ref_seq START 2040;
CREATE SEQUENCE tradein_ref_seq  START 1075;

CREATE TABLE applications (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference         text NOT NULL UNIQUE,
  kind              text NOT NULL CHECK (kind IN ('purchase', 'trade_in')),
  customer_id       uuid NOT NULL REFERENCES users(id),
  vehicle_id        uuid REFERENCES vehicles(id),
  status            text NOT NULL,
  payment_method    text CHECK (payment_method IN ('finance', 'cash')),
  details           jsonb NOT NULL DEFAULT '{}'::jsonb,
  offer_cents       bigint,
  offer_expires_at  timestamptz,
  lender_decision   text CHECK (lender_decision IN ('pending', 'approved', 'declined')),
  linked_trade_in   uuid REFERENCES applications(id),
  assigned_to       uuid REFERENCES users(id),
  internal_notes    jsonb NOT NULL DEFAULT '[]'::jsonb,
  customer_message  text,
  version           int NOT NULL DEFAULT 1,
  submitted_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'purchase' OR vehicle_id IS NOT NULL)
);
CREATE INDEX applications_customer_idx ON applications (customer_id);
CREATE INDEX applications_kind_status_idx ON applications (kind, status);

CREATE TABLE application_events (
  id              bigserial PRIMARY KEY,
  application_id  uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  label           text NOT NULL,
  actor_id        uuid REFERENCES users(id),
  customer_visible boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE documents (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id  uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  doc_type        text NOT NULL CHECK (doc_type IN ('drivers_license', 'proof_of_address', 'proof_of_insurance', 'purchase_agreement', 'service_history', 'title')),
  status          text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'scanning', 'pending_review', 'verified', 'rejected', 'not_ready')),
  filename        text,
  mime_type       text,
  size_bytes      int,
  storage_key     text,
  rejection_reason text,
  uploaded_at     timestamptz,
  verified_by     uuid REFERENCES users(id),
  verified_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id, doc_type)
);

CREATE TABLE deliveries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id  uuid NOT NULL UNIQUE REFERENCES applications(id) ON DELETE CASCADE,
  method          text NOT NULL CHECK (method IN ('home', 'pickup')),
  address         jsonb,
  scheduled_for   timestamptz NOT NULL,
  time_window     text NOT NULL,
  instructions    text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE inquiry_ref_seq START 3100;
CREATE TABLE inquiries (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference   text NOT NULL UNIQUE DEFAULT ('IQ-' || nextval('inquiry_ref_seq')),
  vehicle_id  uuid NOT NULL REFERENCES vehicles(id),
  user_id     uuid REFERENCES users(id),
  name        text NOT NULL,
  email       citext NOT NULL,
  phone       text,
  topic       text NOT NULL,
  message     text,
  contact_preference text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       text NOT NULL,
  body        text NOT NULL,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

CREATE TABLE workspace_settings (
  id          boolean PRIMARY KEY DEFAULT true CHECK (id),
  settings    jsonb NOT NULL,
  version     int NOT NULL DEFAULT 1,
  updated_by  uuid REFERENCES users(id),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- Audit log: append-only. UPDATE, DELETE and TRUNCATE are rejected at the
-- database level so no application bug or compromised handler can rewrite it.
-- ---------------------------------------------------------------------------
CREATE TABLE audit_logs (
  id              bigserial PRIMARY KEY,
  event_id        text GENERATED ALWAYS AS ('EVT-' || lpad(id::text, 6, '0')) STORED UNIQUE,
  occurred_at     timestamptz NOT NULL DEFAULT now(),
  actor_id        uuid REFERENCES users(id) ON DELETE SET NULL,
  actor_label     text,
  actor_role      text,
  action          text NOT NULL,
  resource_type   text,
  resource_id     text,
  resource_label  text,
  result          text NOT NULL DEFAULT 'success' CHECK (result IN ('success', 'denied', 'failure')),
  before_state    jsonb,
  after_state     jsonb,
  reason          text,
  ip              text,
  user_agent      text,
  request_id      text
);
CREATE INDEX audit_logs_time_idx ON audit_logs (occurred_at DESC);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_id);
CREATE INDEX audit_logs_resource_idx ON audit_logs (resource_type, resource_id);

CREATE FUNCTION audit_logs_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only (% rejected)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_logs_no_update   BEFORE UPDATE ON audit_logs FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
CREATE TRIGGER audit_logs_no_delete   BEFORE DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_immutable();
