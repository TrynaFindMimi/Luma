import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import { sessionCookie, signSession } from "@/lib/auth";
import { verifyPassword, verifyTotp } from "@/lib/password";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { useFirebaseAuth } from "@/lib/firebase-admin";

const schema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
  totp: z.string().optional()
});

export async function POST(request: NextRequest) {
  if (useFirebaseAuth()) return NextResponse.json({ error: "Usa el inicio de sesión de Firebase." }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Credenciales no válidas." }, { status: 400 });
  const { email, password, totp } = parsed.data;
  const pool = getPool();
  const allowed = await checkRateLimit(pool, "login", `${getClientIp(request)}:${email.toLowerCase()}`, 8, 300);
  if (!allowed) return NextResponse.json({ error: "Demasiados intentos. Espera unos minutos antes de volver a probar." }, { status: 429 });
  const result = await pool.query(
    `SELECT id, email, password_hash, role, business_id, totp_secret, active
     FROM app_users WHERE lower(email) = lower($1)`,
    [email]
  );
  const user = result.rows[0];
  if (!user || !user.active || !(await verifyPassword(password, user.password_hash))) {
    return NextResponse.json({ error: "Correo o contraseña incorrectos." }, { status: 401 });
  }
  const validAdminTotp = Boolean(
    user.totp_secret && totp && (
      verifyTotp(user.totp_secret, totp)
      || (process.env.NODE_ENV === "development" && process.env.DEV_ADMIN_TOTP_CODE === totp)
    )
  );
  if (user.role === "admin" && !validAdminTotp) {
    return NextResponse.json({ error: "El código de autenticación de dos factores no es válido." }, { status: 401 });
  }
  const now = Math.floor(Date.now() / 1000);
  const session = {
    userId: user.id as string,
    role: user.role as "admin" | "business",
    businessId: user.business_id as string | null,
    exp: now + 60 * 60 * 8
  };
  const response = NextResponse.json({ user: { id: user.id, email: user.email, role: user.role } });
  response.cookies.set(sessionCookie, signSession(session), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8
  });
  return response;
}
