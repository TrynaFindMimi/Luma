import { createHash, randomBytes } from "node:crypto";

export function issueCustomerCardAccess() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: createHash("sha256").update(token).digest("hex")
  };
}

export function hashCustomerCardAccess(token: string) {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw new Error("El enlace de la tarjeta no es válido.");
  return createHash("sha256").update(token).digest("hex");
}

export function makeCustomerCardUrl(token: string) {
  const origin = process.env.APP_ORIGIN ?? "http://localhost:3000";
  return `${origin}/card?access=${encodeURIComponent(token)}`;
}
