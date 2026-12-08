import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "No has iniciado sesión." }, { status: 401 });
  return NextResponse.json({ user: { id: session.userId, role: session.role, businessId: session.businessId } });
}
