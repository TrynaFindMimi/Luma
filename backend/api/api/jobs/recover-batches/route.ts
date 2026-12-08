import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { firebaseRecoverPendingBatches } from "@/lib/firebase-store";
import { useFirestore } from "@/lib/firebase-admin";

function matchesSecret(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!useFirestore()) return NextResponse.json({ error: "Job no habilitado en el proveedor actual." }, { status: 404 });
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !matchesSecret(authorization, secret)) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  return NextResponse.json(await firebaseRecoverPendingBatches());
}
