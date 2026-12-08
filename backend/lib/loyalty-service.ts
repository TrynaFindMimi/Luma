import type { PoolClient } from "pg";
import { calculateDiscount, calculateVisitProgress } from "@/lib/loyalty";
import { verifyVisitChallenge } from "@/lib/visit-challenge";

export async function registerVisit(client: PoolClient, input: {
  businessId: string; actorId: string; serial: string; idempotencyKey: string;
}) {
  await client.query("BEGIN");
  try {
    const serial = input.serial.trim().toUpperCase();
    const replay = await client.query(
      `SELECT cv.card_id, cv.visit_number, cv.stamps_after, cv.rewards_earned, c.visits_total, c.rewards_available,
        rpv.discount_percent
       FROM card_visits cv JOIN cards c ON c.id = cv.card_id
       JOIN reward_program_versions rpv ON rpv.id = c.reward_program_version_id
       WHERE cv.business_id = $1 AND cv.idempotency_key = $2`,
      [input.businessId, input.idempotencyKey]
    );
    if (replay.rowCount) {
      const card = await client.query(`SELECT serial_code FROM cards WHERE id = $1`, [replay.rows[0].card_id]);
      if (card.rows[0]?.serial_code !== serial) throw new Error("La clave idempotente ya se usó para otra tarjeta.");
      await client.query("COMMIT");
      return {
        status: "visit_recorded", replayed: true, visitsTotal: Number(replay.rows[0].visits_total),
        stampsCount: Number(replay.rows[0].stamps_after), rewardsEarned: Number(replay.rows[0].rewards_earned),
        rewardsAvailable: Number(replay.rows[0].rewards_available),
        discountPercent: Number(replay.rows[0].discount_percent)
      };
    }

    const result = await client.query(
      `SELECT c.id, c.status, c.stamps_count, c.visits_total, c.rewards_available,
        rpv.visits_required, rpv.discount_percent
       FROM cards c
       JOIN businesses b ON b.id = c.business_id AND b.active = true
       JOIN reward_program_versions rpv ON rpv.id = c.reward_program_version_id
       WHERE c.business_id = $1 AND c.serial_code = $2
       FOR UPDATE OF c`,
      [input.businessId, serial]
    );
    if (!result.rowCount || result.rows[0].status !== "active") throw new Error("No se encontró una tarjeta activa para este negocio.");
    const card = result.rows[0];
    const concurrentReplay = await client.query(
      `SELECT cv.card_id, cv.visit_number, cv.stamps_after, cv.rewards_earned, rpv.discount_percent
       FROM card_visits cv
       JOIN cards c ON c.id = cv.card_id
       JOIN reward_program_versions rpv ON rpv.id = c.reward_program_version_id
       WHERE cv.business_id = $1 AND cv.idempotency_key = $2`,
      [input.businessId, input.idempotencyKey]
    );
    if (concurrentReplay.rowCount) {
      if (concurrentReplay.rows[0].card_id !== card.id) throw new Error("La clave idempotente ya se usó para otra tarjeta.");
      const current = await client.query(`SELECT visits_total, rewards_available FROM cards WHERE id = $1`, [card.id]);
      await client.query("COMMIT");
      return {
        status: "visit_recorded", replayed: true, visitsTotal: Number(current.rows[0].visits_total),
        stampsCount: Number(concurrentReplay.rows[0].stamps_after),
        rewardsEarned: Number(concurrentReplay.rows[0].rewards_earned),
        rewardsAvailable: Number(current.rows[0].rewards_available),
        discountPercent: Number(concurrentReplay.rows[0].discount_percent)
      };
    }
    const progress = calculateVisitProgress(Number(card.stamps_count), Number(card.visits_required));
    const visitsTotal = Number(card.visits_total) + 1;
    const rewardsAvailable = Number(card.rewards_available) + progress.rewardsEarned;
    await client.query(
      `UPDATE cards SET stamps_count = $2, visits_total = $3, rewards_available = $4 WHERE id = $1`,
      [card.id, progress.stampsAfter, visitsTotal, rewardsAvailable]
    );
    await client.query(
      `INSERT INTO card_visits (business_id, card_id, actor_id, idempotency_key, visit_number, stamps_after, rewards_earned)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [input.businessId, card.id, input.actorId, input.idempotencyKey, visitsTotal, progress.stampsAfter, progress.rewardsEarned]
    );
    await client.query(
      `INSERT INTO audit_events (actor_id, business_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, 'loyalty.visit_recorded', 'card', $3, $4::jsonb)`,
      [input.actorId, input.businessId, card.id, JSON.stringify({
        visitNumber: visitsTotal, stampsCount: progress.stampsAfter, rewardsEarned: progress.rewardsEarned,
        visitsRequired: Number(card.visits_required), discountPercent: Number(card.discount_percent)
      })]
    );
    await client.query("COMMIT");
    return {
      status: "visit_recorded", replayed: false, visitsTotal, stampsCount: progress.stampsAfter,
      rewardsEarned: progress.rewardsEarned, rewardsAvailable, discountPercent: Number(card.discount_percent)
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function redeemReward(client: PoolClient, input: {
  businessId: string; actorId: string; serial: string; purchaseAmountMinor: number; idempotencyKey: string;
}) {
  await client.query("BEGIN");
  try {
    const serial = input.serial.trim().toUpperCase();
    const prior = await client.query(
      `SELECT r.card_id, r.amount_minor, r.purchase_amount_minor, r.discount_percent, c.serial_code, c.rewards_available
       FROM redemptions r JOIN cards c ON c.id = r.card_id
       WHERE r.business_id = $1 AND r.idempotency_key = $2`,
      [input.businessId, input.idempotencyKey]
    );
    if (prior.rowCount) {
      if (prior.rows[0].serial_code !== serial) throw new Error("La clave idempotente ya se usó para otra tarjeta.");
      await client.query("COMMIT");
      return {
        status: "reward_redeemed", replayed: true, discountMinor: Number(prior.rows[0].amount_minor),
        purchaseAmountMinor: Number(prior.rows[0].purchase_amount_minor),
        discountPercent: Number(prior.rows[0].discount_percent), rewardsAvailable: Number(prior.rows[0].rewards_available)
      };
    }
    const result = await client.query(
      `SELECT c.id, c.status, c.rewards_available, rpv.id AS version_id, rpv.discount_percent
       FROM cards c
       JOIN businesses b ON b.id = c.business_id AND b.active = true
       JOIN reward_program_versions rpv ON rpv.id = c.reward_program_version_id
       WHERE c.business_id = $1 AND c.serial_code = $2
       FOR UPDATE OF c`,
      [input.businessId, serial]
    );
    if (!result.rowCount || result.rows[0].status !== "active") throw new Error("No se encontró una tarjeta activa para este negocio.");
    const card = result.rows[0];
    const concurrentReplay = await client.query(
      `SELECT r.card_id, r.amount_minor, r.purchase_amount_minor, r.discount_percent
       FROM redemptions r WHERE r.business_id = $1 AND r.idempotency_key = $2`,
      [input.businessId, input.idempotencyKey]
    );
    if (concurrentReplay.rowCount) {
      if (concurrentReplay.rows[0].card_id !== card.id) throw new Error("La clave idempotente ya se usó para otra tarjeta.");
      await client.query("COMMIT");
      return {
        status: "reward_redeemed", replayed: true,
        discountMinor: Number(concurrentReplay.rows[0].amount_minor),
        purchaseAmountMinor: Number(concurrentReplay.rows[0].purchase_amount_minor),
        discountPercent: Number(concurrentReplay.rows[0].discount_percent),
        rewardsAvailable: Number(card.rewards_available)
      };
    }
    if (Number(card.rewards_available) < 1) throw new Error("Esta tarjeta aún no tiene un descuento disponible.");
    const discountPercent = Number(card.discount_percent);
    const discountMinor = calculateDiscount(input.purchaseAmountMinor, discountPercent);
    if (discountMinor < 1) throw new Error("El importe de compra no permite aplicar el descuento.");
    const rewardsAvailable = Number(card.rewards_available) - 1;
    await client.query(`UPDATE cards SET rewards_available = $2 WHERE id = $1`, [card.id, rewardsAvailable]);
    await client.query(
      `INSERT INTO redemptions (
        business_id, card_id, amount_minor, actor_id, idempotency_key,
        purchase_amount_minor, discount_percent, reward_program_version_id
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [input.businessId, card.id, discountMinor, input.actorId, input.idempotencyKey,
        input.purchaseAmountMinor, discountPercent, card.version_id]
    );
    await client.query(
      `INSERT INTO audit_events (actor_id, business_id, action, entity_type, entity_id, metadata)
       VALUES ($1, $2, 'loyalty.reward_redeemed', 'card', $3, $4::jsonb)`,
      [input.actorId, input.businessId, card.id, JSON.stringify({
        discountMinor, purchaseAmountMinor: input.purchaseAmountMinor, discountPercent, rewardsAvailable
      })]
    );
    await client.query("COMMIT");
    return { status: "reward_redeemed", replayed: false, discountMinor, purchaseAmountMinor: input.purchaseAmountMinor, discountPercent, rewardsAvailable };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function claimVisitByChallenge(client: PoolClient, input: { token: string; serial: string }) {
  const verified = verifyVisitChallenge(input.token);
  if (!verified) return { status: "expired", message: "Este QR de visita venció. Pide al negocio que muestre uno nuevo." };
  await client.query("BEGIN");
  try {
    const challenge = await client.query(
      `SELECT id, business_id, expires_at FROM visit_challenges
       WHERE id = $1 AND token_hash = $2 AND expires_at > now()`,
      [verified.challengeId, verified.tokenHash]
    );
    if (!challenge.rowCount) {
      await client.query("ROLLBACK");
      return { status: "expired", message: "Este QR de visita venció. Pide al negocio que muestre uno nuevo." };
    }

    const serial = input.serial.trim().toUpperCase();
    const cardResult = await client.query(
      `SELECT c.id, c.status, c.stamps_count, c.visits_total, c.rewards_available,
        rpv.visits_required, rpv.discount_percent
       FROM cards c
       JOIN businesses b ON b.id = c.business_id AND b.active = true
       JOIN reward_program_versions rpv ON rpv.id = c.reward_program_version_id
       WHERE c.business_id = $1 AND c.serial_code = $2
       FOR UPDATE OF c`,
      [challenge.rows[0].business_id, serial]
    );
    if (!cardResult.rowCount || cardResult.rows[0].status !== "active") {
      await client.query("ROLLBACK");
      return { status: "card_unavailable", message: "No encontramos una tarjeta activa para este negocio. Revisa la serie e inténtalo otra vez." };
    }
    const card = cardResult.rows[0];
    const used = await client.query(
      `SELECT 1 FROM visit_challenge_uses WHERE challenge_id = $1 AND card_id = $2`,
      [verified.challengeId, card.id]
    );
    if (used.rowCount) {
      await client.query("ROLLBACK");
      return {
        status: "already_marked", message: "Esta visita ya quedó marcada en tu tarjeta.",
        stampsCount: Number(card.stamps_count), visitsRequired: Number(card.visits_required),
        rewardsAvailable: Number(card.rewards_available), discountPercent: Number(card.discount_percent)
      };
    }
    const recent = await client.query(
      `SELECT 1 FROM card_visits
       WHERE business_id = $1 AND card_id = $2 AND source = 'customer_qr'
         AND created_at > now() - interval '12 hours'
       LIMIT 1`,
      [challenge.rows[0].business_id, card.id]
    );
    if (recent.rowCount) {
      await client.query("ROLLBACK");
      return { status: "visit_too_soon", message: "Ya registraste una visita recientemente. Vuelve a marcarla en tu próxima visita al negocio." };
    }

    const progress = calculateVisitProgress(Number(card.stamps_count), Number(card.visits_required));
    const visitsTotal = Number(card.visits_total) + 1;
    const rewardsAvailable = Number(card.rewards_available) + progress.rewardsEarned;
    const idempotencyKey = `visit-qr:${verified.challengeId}:${card.id}`;
    await client.query(
      `INSERT INTO visit_challenge_uses (challenge_id, card_id) VALUES ($1, $2)`,
      [verified.challengeId, card.id]
    );
    await client.query(
      `UPDATE cards SET stamps_count = $2, visits_total = $3, rewards_available = $4 WHERE id = $1`,
      [card.id, progress.stampsAfter, visitsTotal, rewardsAvailable]
    );
    await client.query(
      `INSERT INTO card_visits (
        business_id, card_id, idempotency_key, visit_number, stamps_after, rewards_earned, source, challenge_id
       ) VALUES ($1, $2, $3, $4, $5, $6, 'customer_qr', $7)`,
      [challenge.rows[0].business_id, card.id, idempotencyKey, visitsTotal,
        progress.stampsAfter, progress.rewardsEarned, verified.challengeId]
    );
    await client.query(
      `INSERT INTO audit_events (business_id, action, entity_type, entity_id, metadata)
       VALUES ($1, 'loyalty.visit_qr_claimed', 'card', $2, $3::jsonb)`,
      [challenge.rows[0].business_id, card.id, JSON.stringify({
        visitNumber: visitsTotal, stampsCount: progress.stampsAfter, rewardsEarned: progress.rewardsEarned,
        visitsRequired: Number(card.visits_required), discountPercent: Number(card.discount_percent), source: "customer_qr"
      })]
    );
    await client.query("COMMIT");
    return {
      status: "visit_marked", visitsTotal, stampsCount: progress.stampsAfter,
      visitsRequired: Number(card.visits_required), rewardsEarned: progress.rewardsEarned,
      rewardsAvailable, discountPercent: Number(card.discount_percent)
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
