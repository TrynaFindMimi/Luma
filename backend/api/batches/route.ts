import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { issueBatch } from "@/lib/issuance";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseIssueBatch, firebaseListBatches } from "@/lib/firebase-store";

const schema = z.object({
  quantity: z.number().int().min(1).max(500),
  idempotencyKey: z.string().min(16).max(100)
});

export async function GET() {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (useFirestore()) return NextResponse.json({ batches: await firebaseListBatches(session) });
  const pool = getPool();
  const values = session.role === "business" ? [session.businessId] : [];
  const where = session.role === "business" ? "WHERE ib.business_id = $1" : "";
  const result = await pool.query(
    `SELECT ib.id, ib.quantity, ib.created_at, b.name AS business_name
     FROM issuance_batches ib JOIN businesses b ON b.id = ib.business_id
     ${where}
     ORDER BY ib.created_at DESC LIMIT 50`,
    values
  );
  return NextResponse.json({
    batches: result.rows.map((row) => ({
      id: row.id,
      name: `${row.business_name} · Tarjeta de fidelidad`,
      amount: Number(row.quantity),
      createdAt: row.created_at
    }))
  });
}

export async function POST(request: NextRequest) {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "Inicia sesión con una cuenta de negocio." }, { status: 401 });
  if (session.role !== "business") return NextResponse.json({ error: "Solo una cuenta de negocio puede emitir tarjetas." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "La cantidad o clave del lote no es válida." }, { status: 400 });
  if (useFirestore()) {
    try {
      const result = await firebaseIssueBatch(session, parsed.data.quantity, parsed.data.idempotencyKey);
      return NextResponse.json(result, { status: result.replayed ? 200 : 201 });
    } catch (error) {
      const message = (error as Error).message;
      return NextResponse.json({ error: message }, { status: message.toLowerCase().includes("cupo") ? 409 : 400 });
    }
  }
  const businessId = session.businessId;
  if (!businessId) return NextResponse.json({ error: "Selecciona un negocio para emitir." }, { status: 400 });
  const pool = getPool();
  const client = await pool.connect();
  try {
    const result = await issueBatch(client, {
      businessId,
      quantity: parsed.data.quantity,
      actorId: session.userId,
      idempotencyKey: parsed.data.idempotencyKey
    });
    return NextResponse.json(result, { status: result.replayed ? 200 : 201 });
  } catch (error) {
    const message = (error as Error).message;
    return NextResponse.json({ error: message }, { status: message.includes("cupo") || message.includes("disponibles") ? 409 : 400 });
  } finally {
    client.release();
  }
}
