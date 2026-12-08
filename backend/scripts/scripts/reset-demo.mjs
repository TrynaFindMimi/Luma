import pg from "pg";

if (process.env.NODE_ENV === "production") throw new Error("No se permite limpiar una base de producción.");
if (!process.env.DATABASE_URL) throw new Error("Configura DATABASE_URL en .env.");
const database = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1", "::1"].includes(database.hostname)) {
  throw new Error("Reset bloqueado: este comando solo permite una base local.");
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const accounts = await client.query(
    `SELECT email FROM app_users WHERE email IN ($1, $2)`,
    [process.env.BOOTSTRAP_ADMIN_EMAIL, process.env.BOOTSTRAP_BUSINESS_EMAIL]
  );
  if (accounts.rowCount !== 2) throw new Error("No encontré las dos cuentas de prueba; ejecuta db:seed antes del reset.");
  await client.query("BEGIN");
  await client.query(`
    TRUNCATE TABLE
      redemptions, card_visits, registration_tokens, customer_card_tokens, cards, issuance_batches,
      quota_ledger, audit_events, design_versions, design_templates,
      request_rate_buckets, visit_challenge_uses, visit_challenges,
      reward_program_versions, reward_programs, business_locations, proximity_campaigns
    RESTART IDENTITY
  `);
  await client.query(
    `DELETE FROM quota_accounts
     WHERE business_id IN (SELECT id FROM businesses WHERE slug LIKE 'integration-%')`
  );
  await client.query(`DELETE FROM businesses WHERE slug LIKE 'integration-%'`);
  await client.query(`DELETE FROM app_users WHERE email NOT IN ($1, $2)`, [
    process.env.BOOTSTRAP_ADMIN_EMAIL, process.env.BOOTSTRAP_BUSINESS_EMAIL
  ]);
  const business = await client.query(`SELECT id FROM businesses WHERE slug = 'cafe-nube'`);
  if (!business.rowCount) throw new Error("Falta el negocio temporal Café Nube; ejecuta db:seed antes del reset.");
  const businessId = business.rows[0].id;
  await client.query(
    `UPDATE quota_accounts SET assigned_count = 0, issued_count = 0, reserved_count = 0,
      returned_count = 0, updated_at = now() WHERE business_id = $1`,
    [businessId]
  );
  const program = await client.query(
    `INSERT INTO reward_programs (business_id, name) VALUES ($1, 'Tarjeta de fidelidad') RETURNING id`,
    [businessId]
  );
  await client.query(
    `INSERT INTO reward_program_versions (program_id, version, visits_required, discount_percent)
     VALUES ($1, 1, 5, 10)`,
    [program.rows[0].id]
  );
  await client.query(`INSERT INTO proximity_campaigns (business_id) VALUES ($1)`, [businessId]);
  await client.query("COMMIT");
  console.log("Base local limpia: se conservaron las dos cuentas temporales y Café Nube sin tarjetas ni cupo.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
