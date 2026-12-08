CREATE TABLE visit_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE RESTRICT,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX visit_challenges_business_expiry_idx ON visit_challenges (business_id, expires_at DESC);

CREATE TABLE visit_challenge_uses (
  challenge_id uuid NOT NULL REFERENCES visit_challenges(id) ON DELETE RESTRICT,
  card_id uuid NOT NULL REFERENCES cards(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, card_id)
);
CREATE INDEX visit_challenge_uses_card_time_idx ON visit_challenge_uses (card_id, created_at DESC);

ALTER TABLE card_visits ADD COLUMN source text NOT NULL DEFAULT 'business'
  CHECK (source IN ('business', 'customer_qr'));
ALTER TABLE card_visits ADD COLUMN challenge_id uuid
  REFERENCES visit_challenges(id) ON DELETE RESTRICT;

CREATE TRIGGER visit_challenges_immutable BEFORE UPDATE OR DELETE ON visit_challenges
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_log_mutation();
CREATE TRIGGER visit_challenge_uses_immutable BEFORE UPDATE OR DELETE ON visit_challenge_uses
  FOR EACH ROW EXECUTE FUNCTION prevent_immutable_log_mutation();
