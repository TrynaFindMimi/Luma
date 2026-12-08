import { randomBytes, scrypt as scryptCallback } from "node:crypto";
import { promisify } from "node:util";
import pg from "pg";

const scrypt = promisify(scryptCallback);

async function passwordHash(password) {
  if (!password || password.length < 14) throw new Error("Las contraseñas bootstrap deben tener 14 caracteres como mínimo.");
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64);
  return `${salt}:${Buffer.from(hash).toString("hex")}`;
}

for (const key of ["DATABASE_URL", "BOOTSTRAP_ADMIN_EMAIL", "BOOTSTRAP_ADMIN_PASSWORD", "BOOTSTRAP_ADMIN_TOTP_SECRET", "BOOTSTRAP_BUSINESS_EMAIL", "BOOTSTRAP_BUSINESS_PASSWORD"]) {
  if (!process.env[key]) throw new Error(`Falta configurar ${key} en .env.`);
}
if (process.env.NODE_ENV === "production") throw new Error("La seed de cuentas de prueba está deshabilitada en producción.");

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  const adminHash = await passwordHash(process.env.BOOTSTRAP_ADMIN_PASSWORD);
  await client.query(
    `INSERT INTO app_users (email, password_hash, role, totp_secret)
     VALUES ($1, $2, 'admin', $3) ON CONFLICT (email) DO NOTHING`,
    [process.env.BOOTSTRAP_ADMIN_EMAIL, adminHash, process.env.BOOTSTRAP_ADMIN_TOTP_SECRET]
  );
  const admin = await client.query(`SELECT id FROM app_users WHERE email = $1`, [process.env.BOOTSTRAP_ADMIN_EMAIL]);
  const business = await client.query(
    `INSERT INTO businesses (name, slug, country_code, currency)
     VALUES ('Café Nube', 'cafe-nube', 'ES', 'EUR')
     ON CONFLICT (slug) DO UPDATE SET slug = EXCLUDED.slug RETURNING id`,
  );
  const businessId = business.rows[0].id;
  const program = await client.query(
    `INSERT INTO reward_programs (business_id) VALUES ($1)
     ON CONFLICT (business_id) DO UPDATE SET business_id = EXCLUDED.business_id RETURNING id`,
    [businessId]
  );
  await client.query(
    `INSERT INTO reward_program_versions (program_id, version, visits_required, discount_percent)
     VALUES ($1, 1, 5, 10) ON CONFLICT (program_id, version) DO NOTHING`,
    [program.rows[0].id]
  );
  await client.query(
    `INSERT INTO quota_accounts (business_id, assigned_count) VALUES ($1, 0)
     ON CONFLICT (business_id) DO NOTHING RETURNING business_id`,
    [businessId]
  );
  const managerHash = await passwordHash(process.env.BOOTSTRAP_BUSINESS_PASSWORD);
  await client.query(
    `INSERT INTO app_users (email, password_hash, role, business_id)
     VALUES ($1, $2, 'business', $3) ON CONFLICT (email) DO NOTHING`,
    [process.env.BOOTSTRAP_BUSINESS_EMAIL, managerHash, businessId]
  );
  await client.query("COMMIT");
  console.log("Cuentas locales de prueba listas; Café Nube parte con cupo cero (sin sobrescribir cuentas existentes).");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
