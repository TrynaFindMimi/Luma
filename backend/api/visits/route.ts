import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { registerVisit } from "@/lib/loyalty-service";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseCheckRateLimit, firebaseRegisterVisit } from "@/lib/firebase-store";

const schema = z.object({ serial: z.string().min(1).max(30), idempotencyKey: z.string().min(16).max(100) });

export async function POST(request: NextRequest) {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "Inicia sesión con una cuenta del negocio." }, { status: 401 });
  if (session.role !== "business" || !session.businessId) return NextResponse.json({ error: "Solo una cuenta de negocio puede registrar visitas." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Revisa la serie y la clave de la visita." }, { status: 400 });
  if (useFirestore()) {
    const allowed = await firebaseCheckRateLimit("business_visit", `${session.businessId}:${getClientIp(request)}`, 60, 300);
    if (!allowed) return NextResponse.json({ error: "Demasiados registros desde este origen. Espera un momento." }, { status: 429 });
    try {
      return NextResponse.json(await firebaseRegisterVisit(session, parsed.data.serial, parsed.data.idempotencyKey));
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 409 });
    }
  }
  const pool = getPool();
  const allowed = await checkRateLimit(pool, "loyalty_visit", `${session.businessId}:${getClientIp(request)}`, 60, 300);
  if (!allowed) return NextResponse.json({ error: "Demasiados registros desde este origen. Espera un momento." }, { status: 429 });
  const client = await pool.connect();
  try {
    const result = await registerVisit(client, {
      businessId: session.businessId, actorId: session.userId,
      serial: parsed.data.serial, idempotencyKey: parsed.data.idempotencyKey
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 409 });
  } finally {
    client.release();
  }
}
