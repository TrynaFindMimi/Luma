CREATE TABLE customer_card_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES cards(id) ON DELETE RESTRICT,
  token_hash char(64) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_accessed_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX customer_card_tokens_card_idx ON customer_card_tokens (card_id, created_at DESC);
