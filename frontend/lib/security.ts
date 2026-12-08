import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 3;

function secret() {
  const value = process.env.REGISTRATION_SIGNING_SECRET;
  if (!value || value.length < 32) throw new Error("REGISTRATION_SIGNING_SECRET debe tener al menos 32 caracteres.");
  return value;
}

export function issueRegistrationToken(cardId: string, now = Math.floor(Date.now() / 1000)) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = now + TOKEN_TTL_SECONDS;
  const payload = `${cardId}.${expiresAt}.${token}`;
  const signature = createHmac("sha256", secret()).update(payload).digest("base64url");
  return {
    token,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiresAt: new Date(expiresAt * 1000),
    signedValue: `${payload}.${signature}`
  };
}

export function verifyRegistrationToken(signedValue: string, now = Math.floor(Date.now() / 1000)) {
  const [cardId, expiresText, token, signature, extra] = signedValue.split(".");
  if (!cardId || !expiresText || !token || !signature || extra) return null;
  const expiresAt = Number(expiresText);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now) return null;
  const payload = `${cardId}.${expiresAt}.${token}`;
  const expected = createHmac("sha256", secret()).update(payload).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  return {
    cardId,
    tokenHash: createHash("sha256").update(token).digest("hex"),
    expiresAt: new Date(expiresAt * 1000)
  };
}

export function makeClaimUrl(signedValue: string) {
  const origin = process.env.APP_ORIGIN ?? "http://localhost:3000";
  return `${origin}/claim?token=${encodeURIComponent(signedValue)}`;
}
