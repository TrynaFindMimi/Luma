import { Pool } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var lumaPool: Pool | undefined;
}

export function getPool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL no está configurada.");
  if (!global.lumaPool) {
    global.lumaPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 12,
      ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined
    });
  }
  return global.lumaPool;
}
