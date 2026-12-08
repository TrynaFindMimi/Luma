import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { redeemReward } from "@/lib/loyalty-service";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseCheckRateLimit, firebaseRedeemReward } from "@/lib/firebase-store";

const schema = z.object({
  serial: z.string().min(1).max(30),
  purchaseAmountMinor: z.number().int().min(1).max(100_000_000),
  idempotencyKey: z.string().min(16).max(100)
});

export async function POST(request: NextRequest) {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "Inicia sesión con una cuenta del negocio." }, { status: 401 });
  if (session.role !== "business" || !session.businessId) return NextResponse.json({ error: "Solo una cuenta de negocio puede aplicar descuentos." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Revisa la tarjeta y el importe de compra." }, { status: 400 });
  if (useFirestore()) {
    const allowed = await firebaseCheckRateLimit("business_redeem", `${session.businessId}:${getClientIp(request)}`, 60, 300);
    if (!allowed) return NextResponse.json({ error: "Demasiados canjes desde este origen. Espera un momento." }, { status: 429 });
    try {
      return NextResponse.json(await firebaseRedeemReward(session, parsed.data));
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 409 });
    }
  }
  const pool = getPool();
  const allowed = await checkRateLimit(pool, "loyalty_redeem", `${session.businessId}:${getClientIp(request)}`, 60, 300);
  if (!allowed) return NextResponse.json({ error: "Demasiados canjes desde este origen. Espera un momento." }, { status: 429 });
  const client = await pool.connect();
  try {
    return NextResponse.json(await redeemReward(client, {
      businessId: session.businessId, actorId: session.userId,
      serial: parsed.data.serial, purchaseAmountMinor: parsed.data.purchaseAmountMinor,
      idempotencyKey: parsed.data.idempotencyKey
    }));
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 409 });
  } finally {
    client.release();
  }
}
