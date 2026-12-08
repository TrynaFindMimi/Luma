import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getFirebaseAuth, useFirebaseAuth } from "@/lib/firebase-admin";

export type Session = { userId: string; role: "admin" | "business"; businessId: string | null; exp: number };
const COOKIE_NAME = "luma_session";

function sessionSecret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET debe tener al menos 32 caracteres.");
  return value;
}

export function signSession(session: Session) {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const signature = createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifySession(value: string): Session | null {
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) return null;
  const expected = createHmac("sha256", sessionSecret()).update(payload).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session;
    if (session.exp <= Math.floor(Date.now() / 1000)) return null;
    if (!["admin", "business"].includes(session.role)) return null;
    return session;
  } catch {
    return null;
  }
}

export async function getSession() {
  const jar = await cookies();
  const value = jar.get(COOKIE_NAME)?.value;
  if (!value) return null;
  if (useFirebaseAuth()) {
    try {
      const decoded = await getFirebaseAuth().verifySessionCookie(value, true);
      const role = decoded.role;
      if (role !== "admin" && role !== "business") return null;
      return {
        userId: decoded.uid,
        role,
        businessId: typeof decoded.businessId === "string" ? decoded.businessId : null,
        exp: decoded.exp
      } satisfies Session;
    } catch {
      return null;
    }
  }
  return verifySession(value);
}

export async function requireRole(role: Session["role"]) {
  const session = await getSession();
  if (!session || (role === "admin" && session.role !== "admin")) return null;
  return session;
}

export const sessionCookie = COOKIE_NAME;
