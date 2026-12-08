import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const VISIT_CHALLENGE_TTL_SECONDS = 60;

function signingSecret() {
  const value = process.env.VISIT_SIGNING_SECRET;
  if (!value || value.length < 32) throw new Error("VISIT_SIGNING_SECRET debe tener al menos 32 caracteres.");
  return value;
}

export function issueVisitChallenge(challengeId: string, now = Math.floor(Date.now() / 1000)) {
  const nonce = randomBytes(32).toString("base64url");
  const expiresAt = now + VISIT_CHALLENGE_TTL_SECONDS;
  const payload = `${challengeId}.${expiresAt}.${nonce}`;
  const signature = createHmac("sha256", signingSecret()).update(payload).digest("base64url");
  return {
    token: `${payload}.${signature}`,
    tokenHash: createHash("sha256").update(nonce).digest("hex"),
    expiresAt: new Date(expiresAt * 1000)
  };
}

export function verifyVisitChallenge(token: string, now = Math.floor(Date.now() / 1000)) {
  const [challengeId, expiryText, nonce, signature, extra] = token.split(".");
  if (!challengeId || !expiryText || !nonce || !signature || extra) return null;
  const expiresAtSeconds = Number(expiryText);
  if (!Number.isSafeInteger(expiresAtSeconds) || expiresAtSeconds <= now) return null;
  const payload = `${challengeId}.${expiresAtSeconds}.${nonce}`;
  const expected = createHmac("sha256", signingSecret()).update(payload).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return {
    challengeId,
    tokenHash: createHash("sha256").update(nonce).digest("hex"),
    expiresAt: new Date(expiresAtSeconds * 1000)
  };
}

export function makeVisitUrl(token: string) {
  const origin = process.env.APP_ORIGIN ?? "http://localhost:3000";
  return `${origin}/visit?challenge=${encodeURIComponent(token)}`;
}
