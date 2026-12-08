import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { assertCanIssue } from "@/lib/domain";
import { issueRegistrationToken, makeClaimUrl } from "@/lib/security";

export type IssuanceInput = {
  businessId: string;
  quantity: number;
  actorId: string;
  idempotencyKey: string;
};

export async function issueBatch(client: PoolClient, input: IssuanceInput): Promise<{
  batchId: string;
  quantity: number;
  replayed: boolean;
  cards?: Array<{ id: string; serial: string; claimUrl: string }>;
}> {
  await client.query("BEGIN");
  try {
    const prior = await client.query(
      "SELECT id, quantity FROM issuance_batches WHERE idempotency_key = $1 AND business_id = $2",
      [input.idempotencyKey, input.businessId]
    );
    if (prior.rowCount) {
      await client.query("COMMIT");
      return { batchId: prior.rows[0].id as string, quantity: Number(prior.rows[0].quantity), replayed: true };
    }

    const business = await client.query(
      `SELECT b.id, b.active, q.assigned_count, q.issued_count, q.reserved_count, q.returned_count
       FROM businesses b JOIN quota_accounts q ON q.business_id = b.id
       WHERE b.id = $1 FOR UPDATE OF b, q`,
      [input.businessId]
    );
    if (!business.rowCount || !business.rows[0].active) throw new Error("El negocio no existe o está desactivado.");
    const quota = business.rows[0];
    assertCanIssue({
      assigned: Number(quota.assigned_count),
      issued: Number(quota.issued_count),
      reserved: Number(quota.reserved_count),
      returned: Number(quota.returned_count)
    }, input.quantity);
    const rewardProgram = await client.query(
      `SELECT rp.id, rpv.id AS version_id
       FROM reward_programs rp
       JOIN reward_program_versions rpv ON rpv.program_id = rp.id AND rpv.version = rp.current_version
       WHERE rp.business_id = $1 AND rp.active = true`,
      [input.businessId]
    );
    if (!rewardProgram.rowCount) throw new Error("Configura una tarjeta de fidelidad antes de emitir.");

    const batchId = randomUUID();
    await client.query(
      `INSERT INTO issuance_batches (id, business_id, quantity, created_by, idempotency_key)
       VALUES ($1, $2, $3, $4, $5)`,
      [batchId, input.businessId, input.quantity, input.actorId, input.idempotencyKey]
    );

    const cards: Array<{ id: string; serial: string; claimUrl: string }> = [];
    for (let i = 0; i < input.quantity; i += 1) {
      const cardId = randomUUID();
      const serial = `LM-${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`;
      const registration = issueRegistrationToken(cardId);
      await client.query(
        `INSERT INTO cards (id, business_id, batch_id, serial_code, status, reward_program_version_id)
         VALUES ($1, $2, $3, $4, 'inactive', $5)`,
        [cardId, input.businessId, batchId, serial, rewardProgram.rows[0].version_id]
      );
      await client.query(
        `INSERT INTO registration_tokens (card_id, token_hash, expires_at, method)
         VALUES ($1, $2, $3, 'qr')`,
        [cardId, registration.tokenHash, registration.expiresAt]
      );
      cards.push({ id: cardId, serial, claimUrl: makeClaimUrl(registration.signedValue) });
    }

    await client.query(
      `UPDATE quota_accounts SET issued_count = issued_count + $2, updated_at = now()
       WHERE business_id = $1`,
      [input.businessId, input.quantity]
    );
    await client.query(
      `INSERT INTO quota_ledger (business_id, movement, quantity, actor_id, reference_id, note)
       VALUES ($1, 'issuance', $2, $3, $4, 'Emisión de lote')`,
      [input.businessId, input.quantity, input.actorId, batchId]
    );
    await client.query(
      `INSERT INTO audit_events (actor_id, business_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, 'cards.issued', 'issuance_batch', $3, $4::jsonb)`,
      [input.actorId, input.businessId, batchId, JSON.stringify({ quantity: input.quantity })]
    );
    await client.query("COMMIT");
    return { batchId, quantity: input.quantity, cards, replayed: false };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
