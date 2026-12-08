import { createHash } from "node:crypto";
import type { Pool } from "pg";

export async function checkRateLimit(pool: Pool, scope: string, identity: string, limit: number, windowSeconds: number) {
  const keyHash = createHash("sha256").update(identity).digest("hex");
  const now = Date.now();
  const windowStart = Math.floor(now / (windowSeconds * 1000)) * windowSeconds;
  const result = await pool.query(
    `INSERT INTO request_rate_buckets (scope, key_hash, window_start, request_count)
     VALUES ($1, $2, to_timestamp($3), 1)
     ON CONFLICT (scope, key_hash, window_start)
     DO UPDATE SET request_count = request_rate_buckets.request_count + 1
     RETURNING request_count`,
    [scope, keyHash, windowStart]
  );
  return Number(result.rows[0].request_count) <= limit;
}

export function getClientIp(request: Request) {
  // In production, trust this header only when the request came through the configured proxy.
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
