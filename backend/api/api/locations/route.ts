import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { getPool } from "@/lib/db";
import { useFirestore } from "@/lib/firebase-admin";
import { firebaseListLocations, firebaseSaveLocations } from "@/lib/firebase-store";

const locationSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(100),
  address: z.string().trim().min(3).max(250),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radiusMeters: z.number().int().min(50).max(5000),
  active: z.boolean().default(true)
});

const campaignSchema = z.object({
  enabled: z.boolean(),
  message: z.string().trim().max(180),
  promotion: z.string().trim().max(180),
  startTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  endTime: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
  timezone: z.string().min(1).max(60),
  maxPerDay: z.number().int().min(1).max(10)
});

export async function GET() {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (session.role !== "business" || !session.businessId) return NextResponse.json({ error: "Inicia sesión con una cuenta de negocio para gestionar ubicaciones." }, { status: 403 });
  if (useFirestore()) {
    try { return NextResponse.json(await firebaseListLocations(session)); }
    catch (error) { return NextResponse.json({ error: (error as Error).message }, { status: 404 }); }
  }
  const [locations, campaign] = await Promise.all([
    getPool().query(
      `SELECT id, name, address, latitude, longitude, radius_m, active
       FROM business_locations WHERE business_id = $1 ORDER BY created_at`,
      [session.businessId]
    ),
    getPool().query(`SELECT enabled, message, promotion, start_time, end_time, timezone, max_per_day FROM proximity_campaigns WHERE business_id = $1`, [session.businessId])
  ]);
  const promo = campaign.rows[0];
  return NextResponse.json({
    locations: locations.rows.map((row) => ({
      id: row.id, name: row.name, address: row.address,
      latitude: Number(row.latitude), longitude: Number(row.longitude),
      radiusMeters: Number(row.radius_m), active: row.active
    })),
    campaign: promo ? {
      enabled: promo.enabled, message: promo.message, promotion: promo.promotion,
      startTime: String(promo.start_time).slice(0, 5), endTime: String(promo.end_time).slice(0, 5),
      timezone: promo.timezone, maxPerDay: Number(promo.max_per_day)
    } : { enabled: false, message: "", promotion: "", startTime: "09:00", endTime: "21:00", timezone: "Europe/Madrid", maxPerDay: 1 }
  });
}

const saveSchema = z.object({
  location: locationSchema.optional(),
  campaign: campaignSchema
});

export async function PUT(request: NextRequest) {
  const session = await requireRole("business");
  if (!session) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (session.role !== "business" || !session.businessId) return NextResponse.json({ error: "Solo una cuenta de negocio puede editar ubicaciones." }, { status: 403 });
  const parsed = saveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Revisa nombre, dirección, coordenadas, radio y campaña." }, { status: 400 });
  if (parsed.data.campaign.startTime >= parsed.data.campaign.endTime) {
    return NextResponse.json({ error: "La hora de cierre debe ser posterior a la hora de inicio." }, { status: 400 });
  }
  if (useFirestore()) {
    try {
      return NextResponse.json(await firebaseSaveLocations(session, parsed.data));
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 409 });
    }
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    let locationId = parsed.data.location?.id;
    if (parsed.data.location) {
      const location = parsed.data.location;
      if (locationId) {
        const updated = await client.query(
          `UPDATE business_locations SET name=$3, address=$4, latitude=$5, longitude=$6,
             radius_m=$7, active=$8, updated_at=now()
           WHERE id=$1 AND business_id=$2 RETURNING id`,
          [locationId, session.businessId, location.name, location.address, location.latitude, location.longitude, location.radiusMeters, location.active]
        );
        if (!updated.rowCount) throw new Error("No se encontró esa ubicación en tu negocio.");
      } else {
        locationId = randomUUID();
        await client.query(
          `INSERT INTO business_locations (id, business_id, name, address, latitude, longitude, radius_m, active)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [locationId, session.businessId, location.name, location.address, location.latitude, location.longitude, location.radiusMeters, location.active]
        );
      }
    }
    const campaign = parsed.data.campaign;
    await client.query(
      `INSERT INTO proximity_campaigns (business_id, enabled, message, promotion, start_time, end_time, timezone, max_per_day, updated_at)
       VALUES ($1,$2,$3,$4,$5::time,$6::time,$7,$8,now())
       ON CONFLICT (business_id) DO UPDATE SET enabled=EXCLUDED.enabled, message=EXCLUDED.message,
         promotion=EXCLUDED.promotion, start_time=EXCLUDED.start_time, end_time=EXCLUDED.end_time,
         timezone=EXCLUDED.timezone, max_per_day=EXCLUDED.max_per_day, updated_at=now()`,
      [session.businessId, campaign.enabled, campaign.message, campaign.promotion, campaign.startTime, campaign.endTime, campaign.timezone, campaign.maxPerDay]
    );
    await client.query(
      `INSERT INTO audit_events (actor_id, business_id, action, entity_type, entity_id, metadata)
       VALUES ($1,$2,'location.proximity_configured','business_location',$3,$4::jsonb)`,
      [session.userId, session.businessId, locationId ?? null, JSON.stringify({
        locationChanged: Boolean(parsed.data.location), campaignEnabled: campaign.enabled,
        radiusMeters: parsed.data.location?.radiusMeters
      })]
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, locationId });
  } catch (error) {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  } finally {
    client.release();
  }
}
