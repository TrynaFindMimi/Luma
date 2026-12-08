import { NextRequest, NextResponse } from "next/server";
import { hashCustomerCardAccess } from "@/lib/customer-card-access";
import { getPool } from "@/lib/db";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseGetCustomerCard } from "@/lib/firebase-store";

export async function GET(request: NextRequest) {
  const access = request.nextUrl.searchParams.get("access") ?? "";
  let tokenHash: string;
  try { tokenHash = hashCustomerCardAccess(access); }
  catch { return NextResponse.json({ error: "El enlace de tu tarjeta no es válido." }, { status: 400 }); }
  let card;
  if (useFirestore()) {
    card = await firebaseGetCustomerCard(access);
  } else {
    const result = await getPool().query(
      `SELECT c.serial_code, c.status, c.stamps_count, c.visits_total, c.rewards_available,
        c.expires_at, b.name AS business_name, rpv.visits_required, rpv.discount_percent
       FROM customer_card_tokens t
       JOIN cards c ON c.id = t.card_id
       JOIN businesses b ON b.id = c.business_id
       LEFT JOIN reward_program_versions rpv ON rpv.id = c.reward_program_version_id
       WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND c.status = 'active'`,
      [tokenHash]
    );
    if (result.rowCount) {
      const row = result.rows[0];
      card = {
        serial: row.serial_code, status: row.status, stampsCount: Number(row.stamps_count),
        visitsRequired: Number(row.visits_required ?? 5), visitsTotal: Number(row.visits_total),
        rewardsAvailable: Number(row.rewards_available), discountPercent: Number(row.discount_percent ?? 10),
        expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
        businessName: row.business_name, backgroundColor: "#173f35"
      };
      await getPool().query(`UPDATE customer_card_tokens SET last_accessed_at = now() WHERE token_hash = $1`, [tokenHash]);
    }
  }
  if (!card) return NextResponse.json({ error: "No encontramos una tarjeta activa para este enlace." }, { status: 404 });
  const response = NextResponse.json(card);
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
