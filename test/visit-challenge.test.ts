import test from "node:test";
import assert from "node:assert/strict";
import { issueVisitChallenge, verifyVisitChallenge } from "../lib/visit-challenge";

process.env.VISIT_SIGNING_SECRET = "test-visit-signing-secret-that-has-more-than-32-bytes";

test("business visit QR is signed, short-lived, and bound to its challenge id", () => {
  const now = 1_800_000_000;
  const challenge = issueVisitChallenge("9e12623d-8864-4f89-9c70-8b2f6d925d61", now);
  const verified = verifyVisitChallenge(challenge.token, now + 1);
  assert.ok(verified);
  assert.equal(verified.challengeId, "9e12623d-8864-4f89-9c70-8b2f6d925d61");
  assert.equal(verified.tokenHash, challenge.tokenHash);
  assert.equal(verifyVisitChallenge(challenge.token, now + 61), null);
  assert.equal(verifyVisitChallenge(`${challenge.token.slice(0, -1)}x`, now + 1), null);
});
