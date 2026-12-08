DROP TRIGGER IF EXISTS visit_challenges_immutable ON visit_challenges;
DROP TRIGGER IF EXISTS visit_challenge_uses_immutable ON visit_challenge_uses;
CREATE INDEX IF NOT EXISTS visit_challenges_expiry_idx ON visit_challenges (expires_at);
