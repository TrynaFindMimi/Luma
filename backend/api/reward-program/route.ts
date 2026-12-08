import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseGetRewardProgram, firebaseSetRewardProgram } from "@/lib/firebase-store";

const schema = z.object({
  visitsRequired: z.union([z.literal(5), z.literal(10)]),
  discountPercent: z.number().min(1).max(100)
});

export async function GET() {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (session.role !== "business" || !session.businessId) return NextResponse.json({ error: "Se necesita una cuenta de negocio." }, { status: 403 });
  if (useFirestore()) {
    try { return NextResponse.json(await firebaseGetRewardProgram(session)); }
    catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 404 }); }
  }
  const pool = getPool();
  const result = await pool.query(
    `SELECT rpv.version, rpv.visits_required, rpv.discount_percent
     FROM reward_programs rp JOIN reward_program_versions rpv
       ON rpv.program_id = rp.id AND rpv.version = rp.current_version
     WHERE rp.business_id = $1 AND rp.active = true`,
    [session.businessId]
  );
  if (!result.rowCount) return NextResponse.json({ error: "Configura un programa de fidelidad." }, { status: 404 });
  return NextResponse.json({
    version: Number(result.rows[0].version),
    visitsRequired: Number(result.rows[0].visits_required),
    discountPercent: Number(result.rows[0].discount_percent)
  });
}

export async function PUT(request: NextRequest) {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (session.role !== "business" || !session.businessId) return NextResponse.json({ error: "Se necesita una cuenta de negocio." }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Elige un umbral de 5 o 10 visitas y un descuento entre 1% y 100%." }, { status: 400 });
  if (useFirestore()) {
    try {
      return NextResponse.json(await firebaseSetRewardProgram(session, parsed.data.visitsRequired, parsed.data.discountPercent), { status: 201 });
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 409 });
    }
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const current = await client.query(`SELECT id, current_version FROM reward_programs WHERE business_id = $1 FOR UPDATE`, [session.businessId]);
    if (!current.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "No hay un programa de fidelidad configurado para este negocio." }, { status: 404 });
    }
    const program = current.rows[0];
    const latest = await client.query(
      `SELECT visits_required, discount_percent FROM reward_program_versions WHERE program_id = $1 AND version = $2`,
      [program.id, program.current_version]
    );
    const same = Number(latest.rows[0]?.visits_required) === parsed.data.visitsRequired
      && Number(latest.rows[0]?.discount_percent) === parsed.data.discountPercent;
    if (same) {
      await client.query("COMMIT");
      return NextResponse.json({ version: Number(program.current_version), ...parsed.data, unchanged: true });
    }
    const version = Number(program.current_version) + 1;
    await client.query(
      `INSERT INTO reward_program_versions (program_id, version, visits_required, discount_percent, created_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [program.id, version, parsed.data.visitsRequired, parsed.data.discountPercent, session.userId]
    );
    await client.query(`UPDATE reward_programs SET current_version = $2, updated_at = now() WHERE id = $1`, [program.id, version]);
    await client.query(
      `INSERT INTO audit_events (actor_id, business_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, 'loyalty.program_version_created', 'reward_program', $3, $4::jsonb)`,
      [session.userId, session.businessId, program.id, JSON.stringify({ version, ...parsed.data })]
    );
    await client.query("COMMIT");
    return NextResponse.json({ version, ...parsed.data }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
