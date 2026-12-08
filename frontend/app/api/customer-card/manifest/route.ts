import { NextRequest, NextResponse } from "next/server";
import { hashCustomerCardAccess } from "@/lib/customer-card-access";
import { getPool } from "@/lib/db";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseGetCustomerCard } from "@/lib/firebase-store";

export async function GET(request: NextRequest) {
  const access = request.nextUrl.searchParams.get("access") ?? "";
  try { hashCustomerCardAccess(access); }
  catch { return NextResponse.json({ error: "No válido." }, { status: 400 }); }
  let card;
  if (useFirestore()) card = await firebaseGetCustomerCard(access);
  else {
    const hash = hashCustomerCardAccess(access);
    const result = await getPool().query(
      `SELECT b.name AS business_name FROM customer_card_tokens t
       JOIN cards c ON c.id = t.card_id JOIN businesses b ON b.id = c.business_id
       WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND c.status = 'active'`,
      [hash]
    );
    if (result.rowCount) card = { businessName: result.rows[0].business_name };
  }
  if (!card) return NextResponse.json({ error: "Tarjeta no disponible." }, { status: 404 });
  const origin = process.env.APP_ORIGIN ?? new URL(request.url).origin;
  const response = NextResponse.json({
    id: `${origin}/card?access=${encodeURIComponent(access)}`,
    name: `${card.businessName} · Tarjeta de fidelidad`,
    short_name: card.businessName,
    description: "Tu tarjeta de sellos y recompensas",
    start_url: `/card?access=${encodeURIComponent(access)}`,
    scope: "/",
    display: "standalone",
    background_color: "#f4f1e7",
    theme_color: "#173f35",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }]
  });
  response.headers.set("Cache-Control", "private, no-store, max-age=0");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
