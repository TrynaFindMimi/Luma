CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role AS ENUM ('admin', 'business');
CREATE TYPE card_status AS ENUM ('inactive', 'active', 'redeemed', 'blocked');
CREATE TYPE quota_movement AS ENUM ('allocation', 'adjustment_increase', 'adjustment_decrease', 'issuance', 'reservation', 'release', 'return');

CREATE TABLE app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role user_role NOT NULL,
  business_id uuid,
  totp_secret text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((role = 'admin' AND business_id IS NULL) OR (role = 'business' AND business_id IS NOT NULL))
);

CREATE TABLE businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  country_code char(2) NOT NULL DEFAULT 'ES',
  currency char(3) NOT NULL DEFAULT 'EUR',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app_users ADD CONSTRAINT app_users_business_fk
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;

CREATE TABLE quota_accounts (
  business_id uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE RESTRICT,
  assigned_count integer NOT NULL DEFAULT 0 CHECK (assigned_count >= 0),
  issued_count integer NOT NULL DEFAULT 0 CHECK (issued_count >= 0),
  reserved_count integer NOT NULL DEFAULT 0 CHECK (reserved_count >= 0),
  returned_count integer NOT NULL DEFAULT 0 CHECK (returned_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (returned_count <= issued_count),
  CHECK (issued_count + reserved_count - returned_count <= assigned_count)
);

CREATE TABLE quota_ledger (
  id bigserial PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  movement quota_movement NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  reference_id uuid,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quota_ledger_business_time_idx ON quota_ledger (business_id, created_at DESC);

CREATE TABLE design_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  approved boolean NOT NULL DEFAULT false,
  spec jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE design_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  template_id uuid REFERENCES design_templates(id) ON DELETE SET NULL,
  version integer NOT NULL,
  spec jsonb NOT NULL,
  validation jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, version)
);

CREATE TABLE issuance_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 500),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, idempotency_key)
);

CREATE TABLE cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES issuance_batches(id) ON DELETE RESTRICT,
  serial_code text NOT NULL UNIQUE,
  status card_status NOT NULL DEFAULT 'inactive',
  balance_minor bigint NOT NULL DEFAULT 0 CHECK (balance_minor >= 0),
  currency char(3) NOT NULL DEFAULT 'EUR',
  expires_at timestamptz,
  design_version_id uuid REFERENCES design_versions(id) ON DELETE SET NULL,
  activated_at timestamptz,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cards_business_status_idx ON cards (business_id, status);
CREATE INDEX cards_batch_idx ON cards (batch_id);

CREATE TABLE registration_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES cards(id) ON DELETE RESTRICT,
  token_hash char(64) NOT NULL UNIQUE,
  method text NOT NULL DEFAULT 'qr' CHECK (method IN ('qr', 'manual', 'nfc')),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE request_rate_buckets (
  scope text NOT NULL,
  key_hash char(64) NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL CHECK (request_count > 0),
  PRIMARY KEY (scope, key_hash, window_start)
);
CREATE INDEX request_rate_buckets_cleanup_idx ON request_rate_buckets (window_start);

CREATE TABLE redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  card_id uuid NOT NULL REFERENCES cards(id) ON DELETE RESTRICT,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  idempotency_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, idempotency_key)
);

CREATE TABLE audit_events (
  id bigserial PRIMARY KEY,
  actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  business_id uuid REFERENCES businesses(id) ON DELETE RESTRICT,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_global_time_idx ON audit_events (created_at DESC);
CREATE INDEX audit_events_business_time_idx ON audit_events (business_id, created_at DESC);

-- Audit and quota ledger are append-only for application roles.
CREATE OR REPLACE FUNCTION prevent_immutable_log_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'This log is append-only';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER quota_ledger_immutable BEFORE UPDATE OR DELETE ON quota_ledger
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_log_mutation();
CREATE TRIGGER audit_events_immutable BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_log_mutation();
