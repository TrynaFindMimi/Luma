import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseListCards } from "@/lib/firebase-store";

export async function GET() {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (useFirestore()) return NextResponse.json({ cards: await firebaseListCards(session) });
  const values = session.role === "business" ? [session.businessId] : [];
  const where = session.role === "business" ? "WHERE c.business_id = $1" : "";
  const result = await getPool().query(
    `SELECT c.serial_code, c.status, c.stamps_count, c.visits_total, c.rewards_available,
      rpv.visits_required, rpv.discount_percent, c.created_at, b.name AS business_name
     FROM cards c
     JOIN businesses b ON b.id = c.business_id
     LEFT JOIN reward_program_versions rpv ON rpv.id = c.reward_program_version_id
     ${where}
     ORDER BY c.created_at DESC LIMIT 200`,
    values
  );
  return NextResponse.json({
    cards: result.rows.map((row) => ({
      serial: row.serial_code,
      status: row.status,
      stampsCount: Number(row.stamps_count),
      visitsRequired: Number(row.visits_required ?? 5),
      visitsTotal: Number(row.visits_total),
      rewardsAvailable: Number(row.rewards_available),
      discountPercent: Number(row.discount_percent ?? 10),
      createdAt: row.created_at,
      businessName: row.business_name
    }))
  });
}
