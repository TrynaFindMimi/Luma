import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

if (!process.env.DATABASE_URL) throw new Error("Configura DATABASE_URL antes de ejecutar migraciones.");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const migrationDirectory = new URL("../db/migrations/", import.meta.url);
  const files = (await readdir(migrationDirectory)).filter((file) => /^\d+_[\w-]+\.sql$/.test(file)).sort();
  for (const file of files) {
    const name = file.replace(/\.sql$/, "");
    const found = await client.query(`SELECT 1 FROM schema_migrations WHERE name = $1`, [name]);
    if (found.rowCount) {
      console.log(`${name} ya estaba aplicada.`);
      continue;
    }
    const migration = await readFile(new URL(file, migrationDirectory), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(migration);
      await client.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [name]);
      await client.query("COMMIT");
      console.log(`${name} aplicada.`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  }
} finally {
  client.release();
  await pool.end();
}
