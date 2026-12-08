import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import { claimBySerial, claimBySignedToken } from "@/lib/claim";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseCheckRateLimit, firebaseClaimCard } from "@/lib/firebase-store";
import { makeCustomerCardUrl } from "@/lib/customer-card-access";

const schema = z.union([
  z.object({ token: z.string().min(1).max(500), phone: z.string().trim().min(8).max(30) }),
  z.object({ serial: z.string().min(1).max(30), phone: z.string().trim().min(8).max(30) })
]);

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "No pudimos validar los datos de registro." }, { status: 400 });
  if (useFirestore()) {
    const allowed = await firebaseCheckRateLimit("claim", getClientIp(request), 12, 300);
    if (!allowed) return NextResponse.json({ error: "Demasiados intentos. Espera unos minutos antes de probar otra vez." }, { status: 429 });
    try {
      const result = await firebaseClaimCard(parsed.data);
      return NextResponse.json(result, { status: result.status === "registered" ? 200 : 409 });
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 });
    }
  }
  const pool = getPool();
  const allowed = await checkRateLimit(pool, "claim", getClientIp(request), 12, 300);
  if (!allowed) return NextResponse.json({ error: "Demasiados intentos. Espera unos minutos antes de probar otra vez." }, { status: 429 });
  const client = await pool.connect();
  try {
    const result = "token" in parsed.data
      ? await claimBySignedToken(client, parsed.data.token, parsed.data.phone)
      : await claimBySerial(client, parsed.data.serial, parsed.data.phone);
    const publicResult = result.status === "registered"
      ? { status: "registered", cardUrl: makeCustomerCardUrl((result as { cardAccessToken: string }).cardAccessToken) }
      : result;
    return NextResponse.json(publicResult, { status: result.status === "registered" ? 200 : 409 });
  } catch (error) {
    if ((error as { code?: string }).code === "23505") {
      return NextResponse.json({ status: "duplicate_phone", message: "Ya existe una tarjeta de fidelidad para este número en el negocio." }, { status: 409 });
    }
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  } finally {
    client.release();
  }
}
