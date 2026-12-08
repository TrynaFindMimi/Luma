import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseDashboardSummary } from "@/lib/firebase-store";

export async function GET() {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (useFirestore()) return NextResponse.json(await firebaseDashboardSummary(session));
  const pool = getPool();
  const isBusiness = session.role === "business";
  const values = isBusiness ? [session.businessId] : [];
  const businessWhere = isBusiness ? "WHERE b.id = $1" : "";
  const cardScope = isBusiness ? "c.business_id = $1 AND " : "";
  const redemptionWhere = isBusiness ? "r.business_id = $1" : "true";
  const result = await pool.query(
    `SELECT
      COALESCE(SUM(q.issued_count - q.returned_count), 0)::bigint AS issued,
      COALESCE(SUM(q.assigned_count - q.issued_count - q.reserved_count + q.returned_count), 0)::bigint AS available,
      COUNT(*) FILTER (WHERE b.active = true)::int AS active_businesses,
      (SELECT COUNT(*) FROM cards c WHERE ${cardScope}c.activated_at IS NOT NULL)::int AS registrations,
      (SELECT COALESCE(SUM(c.visits_total), 0) FROM cards c WHERE ${cardScope}true)::bigint AS visits,
      (SELECT COUNT(*) FROM redemptions r WHERE ${redemptionWhere})::int AS redemptions
     FROM businesses b JOIN quota_accounts q ON q.business_id = b.id
     ${businessWhere}`,
    values
  );
  const row = result.rows[0];
  return NextResponse.json({
    issued: Number(row.issued),
    available: Number(row.available),
    activeBusinesses: Number(row.active_businesses),
    registrations: Number(row.registrations),
    visits: Number(row.visits),
    redemptions: Number(row.redemptions)
  });
}
