import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import { verifyRegistrationToken } from "@/lib/security";
import { normalizeCustomerPhone } from "@/lib/customer-phone";
import { issueCustomerCardAccess } from "@/lib/customer-card-access";

const SAFE_ALREADY_CLAIMED = { status: "already_registered", message: "Esta tarjeta ya fue registrada." };

export async function claimBySignedToken(client: PoolClient, signedValue: string, phone: string) {
  const verified = verifyRegistrationToken(signedValue);
  if (!verified) throw new Error("El enlace de registro no es válido o ha vencido.");
  const contact = normalizeCustomerPhone(phone);
  await client.query("BEGIN");
  try {
    const result = await client.query(
      `SELECT rt.id, rt.consumed_at, rt.expires_at, c.id AS card_id, c.business_id, c.status
       FROM registration_tokens rt JOIN cards c ON c.id = rt.card_id
       WHERE rt.card_id = $1 AND rt.token_hash = $2
       FOR UPDATE OF rt, c`,
      [verified.cardId, verified.tokenHash]
    );
    if (!result.rowCount || result.rows[0].expires_at <= new Date() || result.rows[0].consumed_at) {
      await client.query("ROLLBACK");
      return SAFE_ALREADY_CLAIMED;
    }
    if (result.rows[0].status === "blocked" || result.rows[0].status === "redeemed") {
      await client.query("ROLLBACK");
      return { status: "unavailable", message: "Esta tarjeta no está disponible para registro." };
    }
    const duplicate = await client.query(
      `SELECT 1 FROM cards
       WHERE business_id = $1 AND customer_phone_hash = $2 AND id <> $3 LIMIT 1`,
      [result.rows[0].business_id, contact.phoneHash, verified.cardId]
    );
    if (duplicate.rowCount) {
      await client.query("ROLLBACK");
      return { status: "duplicate_phone", message: "Ya existe una tarjeta de fidelidad para este número en el negocio." };
    }
    await client.query(
      `UPDATE registration_tokens SET consumed_at = now(), method = 'qr' WHERE id = $1`,
      [result.rows[0].id]
    );
    await client.query(
      `UPDATE cards SET status = 'active', activated_at = now(), customer_phone_hash = $2,
       customer_phone_last4 = $3 WHERE id = $1`,
      [verified.cardId, contact.phoneHash, contact.last4]
    );
    const cardAccess = issueCustomerCardAccess();
    await client.query(
      `INSERT INTO customer_card_tokens (card_id, token_hash) VALUES ($1, $2)`,
      [verified.cardId, cardAccess.tokenHash]
    );
    await client.query(
      `INSERT INTO audit_events (business_id, action, entity_type, entity_id, metadata)
       SELECT c.business_id, 'card.claimed', 'card', c.id, $2::jsonb FROM cards c WHERE c.id = $1`,
      [verified.cardId, JSON.stringify({ method: "qr" })]
    );
    await client.query("COMMIT");
    return { status: "registered", cardId: verified.cardId, cardAccessToken: cardAccess.token };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function claimBySerial(client: PoolClient, serial: string, phone: string) {
  const normalized = serial.trim().toUpperCase();
  if (!/^LM-[A-Z0-9]{10}$/.test(normalized)) throw new Error("Revisa el código de serie e inténtalo de nuevo.");
  const contact = normalizeCustomerPhone(phone);
  await client.query("BEGIN");
  try {
    const result = await client.query(
      `SELECT c.id, c.business_id, c.status, rt.id AS token_id, rt.consumed_at, rt.expires_at
       FROM cards c JOIN registration_tokens rt ON rt.card_id = c.id
       WHERE c.serial_code = $1 FOR UPDATE OF c, rt`,
      [normalized]
    );
    if (!result.rowCount || result.rows[0].consumed_at || result.rows[0].expires_at <= new Date()) {
      await client.query("ROLLBACK");
      return SAFE_ALREADY_CLAIMED;
    }
    if (result.rows[0].status !== "inactive") {
      await client.query("ROLLBACK");
      return SAFE_ALREADY_CLAIMED;
    }
    const duplicate = await client.query(
      `SELECT 1 FROM cards
       WHERE business_id = $1 AND customer_phone_hash = $2 AND id <> $3 LIMIT 1`,
      [result.rows[0].business_id, contact.phoneHash, result.rows[0].id]
    );
    if (duplicate.rowCount) {
      await client.query("ROLLBACK");
      return { status: "duplicate_phone", message: "Ya existe una tarjeta de fidelidad para este número en el negocio." };
    }
    await client.query(
      `UPDATE registration_tokens SET consumed_at = now(), method = 'manual' WHERE id = $1`,
      [result.rows[0].token_id]
    );
    await client.query(
      `UPDATE cards SET status = 'active', activated_at = now(), customer_phone_hash = $2,
       customer_phone_last4 = $3 WHERE id = $1`,
      [result.rows[0].id, contact.phoneHash, contact.last4]
    );
    const cardAccess = issueCustomerCardAccess();
    await client.query(
      `INSERT INTO customer_card_tokens (card_id, token_hash) VALUES ($1, $2)`,
      [result.rows[0].id, cardAccess.tokenHash]
    );
    await client.query(
      `INSERT INTO audit_events (business_id, action, entity_type, entity_id, metadata)
       VALUES ($1, 'card.claimed', 'card', $2, $3::jsonb)`,
      [result.rows[0].business_id ?? null, result.rows[0].id, JSON.stringify({ method: "manual", serialHash: createHash("sha256").update(normalized).digest("hex") })]
    );
    await client.query("COMMIT");
    return { status: "registered", cardId: result.rows[0].id, cardAccessToken: cardAccess.token };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
