import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { claimVisitByChallenge } from "@/lib/loyalty-service";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseCheckRateLimit, firebaseClaimVisitByChallenge } from "@/lib/firebase-store";

const schema = z.object({
  challenge: z.string().min(1).max(500),
  serial: z.string().min(1).max(30)
});

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Escanea el QR del negocio e introduce la serie de tu tarjeta." }, { status: 400 });
  if (useFirestore()) {
    const allowed = await firebaseCheckRateLimit("customer_visit_qr", getClientIp(request), 20, 300);
    if (!allowed) return NextResponse.json({ error: "Has intentado marcar varias visitas. Espera un momento y vuelve a probar." }, { status: 429 });
    try {
      const result = await firebaseClaimVisitByChallenge({ token: parsed.data.challenge, serial: parsed.data.serial });
      return NextResponse.json(result, { status: result.status === "visit_marked" || result.status === "already_marked" ? 200 : 409 });
    } catch {
      return NextResponse.json({ error: "No pudimos registrar la visita. Comprueba el QR y la serie e inténtalo otra vez." }, { status: 409 });
    }
  }
  const pool = getPool();
  const allowed = await checkRateLimit(pool, "customer_visit_qr", getClientIp(request), 20, 300);
  if (!allowed) return NextResponse.json({ error: "Has intentado marcar varias visitas. Espera un momento y vuelve a probar." }, { status: 429 });
  const client = await pool.connect();
  try {
    const result = await claimVisitByChallenge(client, {
      token: parsed.data.challenge,
      serial: parsed.data.serial
    });
    const status = result.status === "visit_marked" ? 200 : 409;
    return NextResponse.json(result, { status });
  } catch {
    return NextResponse.json({ error: "No pudimos registrar la visita. Comprueba el QR y la serie e inténtalo otra vez." }, { status: 409 });
  } finally {
    client.release();
  }
}
