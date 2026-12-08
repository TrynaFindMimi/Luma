import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getPool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseCreateBusiness, firebaseListBusinesses } from "@/lib/firebase-store";

export async function GET() {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (useFirestore()) return NextResponse.json({ role: session.role, businesses: await firebaseListBusinesses(session) });
  const pool = getPool();
  const values = session.role === "admin" ? [] : [session.businessId];
  const where = session.role === "admin" ? "" : "WHERE b.id = $1";
  const result = await pool.query(
    `SELECT b.id, b.name, b.slug, b.active, b.country_code, b.currency,
      q.assigned_count AS assigned, q.issued_count - q.returned_count AS issued, q.reserved_count AS reserved,
      q.returned_count AS returned,
      q.assigned_count - q.issued_count - q.reserved_count + q.returned_count AS available
     FROM businesses b JOIN quota_accounts q ON q.business_id = b.id ${where}
     ORDER BY b.created_at DESC`,
    values
  );
  return NextResponse.json({ role: session.role, businesses: result.rows });
}

const createSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
  countryCode: z.string().length(2).default("ES"),
  currency: z.string().length(3).default("EUR"),
  visitsRequired: z.union([z.literal(5), z.literal(10)]).default(5),
  discountPercent: z.number().min(1).max(100).default(10),
  quota: z.number().int().min(0).max(1_000_000)
});

export async function POST(request: NextRequest) {
  const session = await requireRole("admin");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Revisa los datos del negocio." }, { status: 400 });
  if (useFirestore()) {
    try {
      return NextResponse.json(await firebaseCreateBusiness(session, parsed.data), { status: 201 });
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 409 });
    }
  }
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { name, slug, countryCode, currency, quota, visitsRequired, discountPercent } = parsed.data;
    const business = await client.query(
      `INSERT INTO businesses (name, slug, country_code, currency) VALUES ($1, $2, $3, $4) RETURNING id`,
      [name, slug, countryCode.toUpperCase(), currency.toUpperCase()]
    );
    const businessId = business.rows[0].id as string;
    await client.query(`INSERT INTO quota_accounts (business_id, assigned_count) VALUES ($1, $2)`, [businessId, quota]);
    const program = await client.query(
      `INSERT INTO reward_programs (business_id) VALUES ($1) RETURNING id`,
      [businessId]
    );
    await client.query(
      `INSERT INTO reward_program_versions (program_id, version, visits_required, discount_percent, created_by)
       VALUES ($1, 1, $2, $3, $4)`,
      [program.rows[0].id, visitsRequired, discountPercent, session.userId]
    );
    if (quota > 0) {
      await client.query(
        `INSERT INTO quota_ledger (business_id, movement, quantity, actor_id, note) VALUES ($1, 'allocation', $2, $3, 'Cupo inicial')`,
        [businessId, quota, session.userId]
      );
    }
    await client.query(
      `INSERT INTO audit_events (actor_id, business_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, 'business.created', 'business', $2, $3::jsonb)`,
      [session.userId, businessId, JSON.stringify({ name, quota })]
    );
    await client.query("COMMIT");
    return NextResponse.json({ id: businessId }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    if ((error as { code?: string }).code === "23505") return NextResponse.json({ error: "Ese identificador de negocio ya está en uso." }, { status: 409 });
    throw error;
  } finally {
    client.release();
  }
}
