import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getFirebaseAuth, useFirebaseAuth } from "@/lib/firebase-admin";
import { sessionCookie } from "@/lib/auth";

const schema = z.object({ idToken: z.string().min(20).max(10_000) });

export async function POST(request: NextRequest) {
  if (!useFirebaseAuth()) return NextResponse.json({ error: "Firebase Auth no está activo en este entorno." }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Token de inicio de sesión no válido." }, { status: 400 });
  try {
    const auth = getFirebaseAuth();
    const decoded = await auth.verifyIdToken(parsed.data.idToken, true);
    if (decoded.role !== "admin" && decoded.role !== "business") {
      return NextResponse.json({ error: "La cuenta no tiene un rol habilitado." }, { status: 403 });
    }
    const firebaseInfo = decoded.firebase as { sign_in_second_factor?: string } | undefined;
    const developmentMfaBypass = process.env.NODE_ENV === "development"
      && process.env.DEV_ADMIN_TOTP_CODE
      && decoded.totpTestBypass === true;
    if (decoded.role === "admin" && !firebaseInfo?.sign_in_second_factor && !developmentMfaBypass) {
      return NextResponse.json({ error: "La cuenta admin necesita MFA TOTP de Firebase para continuar." }, { status: 403 });
    }
    if (decoded.role === "business" && typeof decoded.businessId !== "string") {
      return NextResponse.json({ error: "La cuenta de negocio no tiene un espacio asignado." }, { status: 403 });
    }
    const cookieValue = await auth.createSessionCookie(parsed.data.idToken, { expiresIn: 1000 * 60 * 60 * 8 });
    const response = NextResponse.json({ ok: true, role: decoded.role });
    response.cookies.set(sessionCookie, cookieValue, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 8
    });
    return response;
  } catch {
    return NextResponse.json({ error: "La sesión Firebase no se pudo verificar." }, { status: 401 });
  }
}
