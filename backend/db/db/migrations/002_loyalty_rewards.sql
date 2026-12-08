CREATE TABLE reward_programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE RESTRICT,
  name text NOT NULL DEFAULT 'Tarjeta de fidelidad',
  current_version integer NOT NULL DEFAULT 1,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE reward_program_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES reward_programs(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  visits_required smallint NOT NULL CHECK (visits_required IN (5, 10)),
  discount_percent numeric(5,2) NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 100),
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (program_id, version)
);

ALTER TABLE cards ADD COLUMN reward_program_version_id uuid
  REFERENCES reward_program_versions(id) ON DELETE RESTRICT;
ALTER TABLE cards ADD COLUMN stamps_count smallint NOT NULL DEFAULT 0 CHECK (stamps_count >= 0);
ALTER TABLE cards ADD COLUMN visits_total integer NOT NULL DEFAULT 0 CHECK (visits_total >= 0);
ALTER TABLE cards ADD COLUMN rewards_available integer NOT NULL DEFAULT 0 CHECK (rewards_available >= 0);

CREATE TABLE card_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  card_id uuid NOT NULL REFERENCES cards(id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
  idempotency_key text NOT NULL,
  visit_number integer NOT NULL CHECK (visit_number > 0),
  stamps_after smallint NOT NULL CHECK (stamps_after >= 0),
  rewards_earned integer NOT NULL DEFAULT 0 CHECK (rewards_earned >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, idempotency_key)
);
CREATE INDEX card_visits_card_time_idx ON card_visits (card_id, created_at DESC);

ALTER TABLE redemptions ADD COLUMN purchase_amount_minor bigint NOT NULL DEFAULT 0
  CHECK (purchase_amount_minor >= 0);
ALTER TABLE redemptions ADD COLUMN discount_percent numeric(5,2)
  CHECK (discount_percent >= 0 AND discount_percent <= 100);
ALTER TABLE redemptions ADD COLUMN reward_program_version_id uuid
  REFERENCES reward_program_versions(id) ON DELETE RESTRICT;

-- Existing merchants receive a conservative default program; new cards pin its version.
INSERT INTO reward_programs (business_id, name)
SELECT id, 'Tarjeta de fidelidad' FROM businesses
ON CONFLICT (business_id) DO NOTHING;

INSERT INTO reward_program_versions (program_id, version, visits_required, discount_percent)
SELECT id, 1, 5, 10 FROM reward_programs
ON CONFLICT (program_id, version) DO NOTHING;

CREATE TRIGGER reward_program_versions_immutable BEFORE UPDATE OR DELETE ON reward_program_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_log_mutation();
CREATE TRIGGER card_visits_immutable BEFORE UPDATE OR DELETE ON card_visits
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_log_mutation();
CREATE TRIGGER redemptions_immutable BEFORE UPDATE OR DELETE ON redemptions
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_log_mutation();
