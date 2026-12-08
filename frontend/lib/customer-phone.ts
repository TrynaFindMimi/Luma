import { createHmac } from "node:crypto";

export function normalizeCustomerPhone(value: string) {
  const normalized = value.trim().replace(/[\s().-]/g, "");
  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    throw new Error("Introduce un teléfono internacional con prefijo de país, por ejemplo +34 600 000 000.");
  }
  const digits = normalized.slice(1);
  const secret = process.env.CUSTOMER_PHONE_HASH_SECRET;
  if (!secret || secret.length < 32) throw new Error("CUSTOMER_PHONE_HASH_SECRET debe tener al menos 32 caracteres.");
  return {
    phoneHash: createHmac("sha256", secret).update(normalized).digest("hex"),
    last4: digits.slice(-4)
  };
}
