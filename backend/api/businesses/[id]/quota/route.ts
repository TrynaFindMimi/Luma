import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { assertQuotaCanBeReduced } from "@/lib/domain";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseAdjustQuota } from "@/lib/firebase-store";

const schema = z.object({ assigned: z.number().int().min(0).max(1_000_000), note: z.string().trim().max(250).optional() });

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const session = await requireRole("admin");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "El nuevo cupo no es válido." }, { status: 400 });
  if (useFirestore()) {
    try {
      return NextResponse.json(await firebaseAdjustQuota(session, id, parsed.data.assigned, parsed.data.note));
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 409 });
    }
  }
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT assigned_count, issued_count, reserved_count, returned_count
       FROM quota_accounts WHERE business_id = $1 FOR UPDATE`,
      [id]
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "No encontramos ese negocio." }, { status: 404 });
    }
    const current = result.rows[0];
    const snapshot = {
      assigned: Number(current.assigned_count), issued: Number(current.issued_count),
      reserved: Number(current.reserved_count), returned: Number(current.returned_count)
    };
    try {
      assertQuotaCanBeReduced(snapshot, parsed.data.assigned);
    } catch (error) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: (error as Error).message }, { status: 409 });
    }
    const delta = parsed.data.assigned - snapshot.assigned;
    await client.query(`UPDATE quota_accounts SET assigned_count = $2, updated_at = now() WHERE business_id = $1`, [id, parsed.data.assigned]);
    if (delta !== 0) {
      await client.query(
        `INSERT INTO quota_ledger (business_id, movement, quantity, actor_id, note)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, delta > 0 ? "adjustment_increase" : "adjustment_decrease", Math.abs(delta), session.userId, parsed.data.note ?? "Ajuste de cupo"]
      );
      await client.query(
        `INSERT INTO audit_events (actor_id, business_id, action, entity_type, metadata)
         VALUES ($1, $2, 'quota.adjusted', 'quota_account', $3::jsonb)`,
        [session.userId, id, JSON.stringify({ previous: snapshot.assigned, assigned: parsed.data.assigned, delta, note: parsed.data.note })]
      );
    }
    await client.query("COMMIT");
    return NextResponse.json({ assigned: parsed.data.assigned, available: parsed.data.assigned - snapshot.issued - snapshot.reserved + snapshot.returned });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
