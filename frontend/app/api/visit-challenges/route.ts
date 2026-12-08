import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { checkRateLimit } from "@/lib/rate-limit";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseCheckRateLimit, firebaseCreateVisitChallenge } from "@/lib/firebase-store";
import { issueVisitChallenge, makeVisitUrl } from "@/lib/visit-challenge";

export async function POST() {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "Inicia sesión con una cuenta del negocio." }, { status: 401 });
  if (session.role !== "business" || !session.businessId) return NextResponse.json({ error: "Solo una cuenta de negocio puede generar su QR de visitas." }, { status: 403 });
  if (useFirestore()) {
    const allowed = await firebaseCheckRateLimit("create_visit_qr", session.businessId, 120, 3600);
    if (!allowed) return NextResponse.json({ error: "Espera un minuto antes de renovar el QR de visitas." }, { status: 429 });
    try { return NextResponse.json(await firebaseCreateVisitChallenge(session), { status: 201 }); }
    catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 409 }); }
  }
  const challengeId = randomUUID();
  const signed = issueVisitChallenge(challengeId);
  const pool = getPool();
  const allowed = await checkRateLimit(pool, "create_visit_qr", session.businessId, 120, 3600);
  if (!allowed) return NextResponse.json({ error: "Espera un minuto antes de renovar el QR de visitas." }, { status: 429 });
  await pool.query(
    `DELETE FROM visit_challenge_uses
     WHERE challenge_id IN (SELECT id FROM visit_challenges WHERE expires_at < now() - interval '1 day')`
  );
  await pool.query(`DELETE FROM visit_challenges WHERE expires_at < now() - interval '1 day'`);
  await pool.query(
    `INSERT INTO visit_challenges (id, business_id, token_hash, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [challengeId, session.businessId, signed.tokenHash, signed.expiresAt]
  );
  return NextResponse.json({
    url: makeVisitUrl(signed.token),
    expiresAt: signed.expiresAt.toISOString(),
    expiresInSeconds: 60
  }, { status: 201 });
}
