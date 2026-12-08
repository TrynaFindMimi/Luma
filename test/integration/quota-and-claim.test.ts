import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { issueBatch } from "../../lib/issuance";
import { claimBySignedToken } from "../../lib/claim";
import { claimVisitByChallenge, registerVisit, redeemReward } from "../../lib/loyalty-service";
import { issueVisitChallenge } from "../../lib/visit-challenge";

const enabled = process.env.RUN_INTEGRATION === "1" && Boolean(process.env.DATABASE_URL);
const pool = enabled ? new Pool({ connectionString: process.env.DATABASE_URL }) : null;

async function fixture(assigned: number) {
  const suffix = randomUUID();
  const client = await pool!.connect();
  try {
    await client.query("BEGIN");
    const actor = await client.query(
      `INSERT INTO app_users (email, password_hash, role) VALUES ($1, 'integration-test', 'admin') RETURNING id`,
      [`test-admin-${suffix}@example.test`]
    );
    const business = await client.query(
      `INSERT INTO businesses (name, slug) VALUES ($1, $2) RETURNING id`,
      [`Integration ${suffix}`, `integration-${suffix}`]
    );
    const businessId = business.rows[0].id as string;
    await client.query(`INSERT INTO quota_accounts (business_id, assigned_count) VALUES ($1, $2)`, [businessId, assigned]);
    const program = await client.query(`INSERT INTO reward_programs (business_id) VALUES ($1) RETURNING id`, [businessId]);
    await client.query(
      `INSERT INTO reward_program_versions (program_id, version, visits_required, discount_percent)
       VALUES ($1, 1, 5, 10)`,
      [program.rows[0].id]
    );
    await client.query(
      `INSERT INTO quota_ledger (business_id, movement, quantity, actor_id, note) VALUES ($1, 'allocation', $2, $3, 'integration fixture')`,
      [businessId, assigned, actor.rows[0].id]
    );
    await client.query("COMMIT");
    const actorId = actor.rows[0].id as string;
    client.release();
    return { businessId, actorId };
  } catch (error) {
    await client.query("ROLLBACK");
    client.release();
    throw error;
  }
}

test("PostgreSQL serializes concurrent batch issuance at the quota boundary", { skip: !enabled }, async () => {
  process.env.REGISTRATION_SIGNING_SECRET ??= "integration-secret-that-is-long-enough-123456";
  process.env.CUSTOMER_PHONE_HASH_SECRET ??= "integration-phone-hash-secret-long-enough-123456";
  process.env.APP_ORIGIN ??= "http://localhost:3000";
  const fixtureData = await fixture(1);
  const run = async (idempotencyKey: string) => {
    const client = await pool!.connect();
    try { return await issueBatch(client, { businessId: fixtureData.businessId, quantity: 1, actorId: fixtureData.actorId, idempotencyKey }); }
    finally { client.release(); }
  };
  const outcomes = await Promise.allSettled([run(randomUUID()), run(randomUUID())]);
  assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(outcomes.filter((item) => item.status === "rejected").length, 1);
  const client = await pool!.connect();
  const result = await client.query(
    `SELECT q.assigned_count, q.issued_count, (SELECT count(*) FROM cards c WHERE c.business_id = q.business_id) AS cards
     FROM quota_accounts q WHERE q.business_id = $1`,
    [fixtureData.businessId]
  );
  assert.equal(Number(result.rows[0].assigned_count), 1);
  assert.equal(Number(result.rows[0].issued_count), 1);
  assert.equal(Number(result.rows[0].cards), 1);
  client.release();
});

test("QR token is consumed once under concurrent claims and a retry is neutral", { skip: !enabled }, async () => {
  process.env.REGISTRATION_SIGNING_SECRET ??= "integration-secret-that-is-long-enough-123456";
  process.env.CUSTOMER_PHONE_HASH_SECRET ??= "integration-phone-hash-secret-long-enough-123456";
  process.env.APP_ORIGIN ??= "http://localhost:3000";
  const fixtureData = await fixture(1);
  const issuer = await pool!.connect();
  const issued = await issueBatch(issuer, { businessId: fixtureData.businessId, quantity: 1, actorId: fixtureData.actorId, idempotencyKey: randomUUID() });
  issuer.release();
  assert.ok(issued.cards?.[0]);
  const claimUrl = new URL(issued.cards![0].claimUrl);
  const signedToken = claimUrl.searchParams.get("token")!;
  const claim = async () => {
    const client = await pool!.connect();
    try { return await claimBySignedToken(client, signedToken, "+34600000001"); }
    finally { client.release(); }
  };
  const outcomes = await Promise.all([claim(), claim()]);
  assert.deepEqual(outcomes.map((item) => item.status).sort(), ["already_registered", "registered"]);
  const verifier = await pool!.connect();
  const card = await verifier.query(`SELECT status FROM cards WHERE id = $1`, [issued.cards[0].id]);
  assert.equal(card.rows[0].status, "active");
  verifier.release();
});

test("one phone cannot activate a second loyalty card for the same business", { skip: !enabled }, async () => {
  process.env.REGISTRATION_SIGNING_SECRET ??= "integration-secret-that-is-long-enough-123456";
  process.env.CUSTOMER_PHONE_HASH_SECRET ??= "integration-phone-hash-secret-long-enough-123456";
  process.env.APP_ORIGIN ??= "http://localhost:3000";
  const fixtureData = await fixture(2);
  const issuer = await pool!.connect();
  const batch = await issueBatch(issuer, {
    businessId: fixtureData.businessId, quantity: 2, actorId: fixtureData.actorId, idempotencyKey: randomUUID()
  });
  issuer.release();
  const phone = "+34600000004";
  for (const [index, card] of batch.cards!.entries()) {
    const client = await pool!.connect();
    const result = await claimBySignedToken(
      client,
      new URL(card.claimUrl).searchParams.get("token")!,
      phone
    );
    client.release();
    assert.equal(result.status, index === 0 ? "registered" : "duplicate_phone");
  }
  const cards = await pool!.query(
    `SELECT status, customer_phone_hash FROM cards WHERE business_id = $1 ORDER BY serial_code`,
    [fixtureData.businessId]
  );
  assert.equal(cards.rows.filter((card) => card.customer_phone_hash).length, 1);
});

test("visits earn a future discount and redemption consumes one reward idempotently", { skip: !enabled }, async () => {
  process.env.REGISTRATION_SIGNING_SECRET ??= "integration-secret-that-is-long-enough-123456";
  process.env.CUSTOMER_PHONE_HASH_SECRET ??= "integration-phone-hash-secret-long-enough-123456";
  process.env.APP_ORIGIN ??= "http://localhost:3000";
  const fixtureData = await fixture(1);
  const issuer = await pool!.connect();
  const batch = await issueBatch(issuer, {
    businessId: fixtureData.businessId, quantity: 1, actorId: fixtureData.actorId, idempotencyKey: randomUUID()
  });
  issuer.release();
  const card = batch.cards![0];
  const claimUrl = new URL(card.claimUrl);
  const token = claimUrl.searchParams.get("token")!;
  const claimClient = await pool!.connect();
  await claimBySignedToken(claimClient, token, "+34600000002");
  claimClient.release();

  for (let visit = 1; visit <= 5; visit += 1) {
    const client = await pool!.connect();
    const result = await registerVisit(client, {
      businessId: fixtureData.businessId, actorId: fixtureData.actorId,
      serial: card.serial, idempotencyKey: randomUUID()
    });
    client.release();
    assert.equal(result.rewardsEarned, visit === 5 ? 1 : 0);
  }
  const redemptionKey = randomUUID();
  const redemptionInput = {
    businessId: fixtureData.businessId, actorId: fixtureData.actorId, serial: card.serial,
    purchaseAmountMinor: 4_500, idempotencyKey: redemptionKey
  };
  const firstClient = await pool!.connect();
  const first = await redeemReward(firstClient, redemptionInput);
  firstClient.release();
  const retryClient = await pool!.connect();
  const retry = await redeemReward(retryClient, redemptionInput);
  retryClient.release();
  assert.equal(first.discountMinor, 450);
  assert.equal(first.rewardsAvailable, 0);
  assert.equal(retry.replayed, true);
  assert.equal(retry.discountMinor, 450);
});

test("customer visit QR adds one stamp per card, prevents replay, and enforces the cooldown", { skip: !enabled }, async () => {
  process.env.REGISTRATION_SIGNING_SECRET ??= "integration-secret-that-is-long-enough-123456";
  process.env.CUSTOMER_PHONE_HASH_SECRET ??= "integration-phone-hash-secret-long-enough-123456";
  process.env.VISIT_SIGNING_SECRET ??= "integration-visit-secret-that-is-long-enough-1234";
  process.env.APP_ORIGIN ??= "http://localhost:3000";
  const fixtureData = await fixture(1);
  const issuer = await pool!.connect();
  const batch = await issueBatch(issuer, {
    businessId: fixtureData.businessId, quantity: 1, actorId: fixtureData.actorId, idempotencyKey: randomUUID()
  });
  issuer.release();
  const card = batch.cards![0];
  const claimClient = await pool!.connect();
  await claimBySignedToken(claimClient, new URL(card.claimUrl).searchParams.get("token")!, "+34600000003");
  claimClient.release();

  const challengeId = randomUUID();
  const challenge = issueVisitChallenge(challengeId);
  const setup = await pool!.connect();
  await setup.query(
    `INSERT INTO visit_challenges (id, business_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)`,
    [challengeId, fixtureData.businessId, challenge.tokenHash, challenge.expiresAt]
  );
  setup.release();
  const claimVisit = async (token: string) => {
    const client = await pool!.connect();
    try { return await claimVisitByChallenge(client, { token, serial: card.serial }); }
    finally { client.release(); }
  };
  const outcomes = await Promise.all([claimVisit(challenge.token), claimVisit(challenge.token)]);
  assert.deepEqual(outcomes.map((item) => item.status).sort(), ["already_marked", "visit_marked"]);
  const progress = await pool!.query(`SELECT stamps_count, visits_total FROM cards WHERE id = $1`, [card.id]);
  assert.equal(Number(progress.rows[0].stamps_count), 1);
  assert.equal(Number(progress.rows[0].visits_total), 1);

  const nextId = randomUUID();
  const nextChallenge = issueVisitChallenge(nextId);
  const nextSetup = await pool!.connect();
  await nextSetup.query(
    `INSERT INTO visit_challenges (id, business_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)`,
    [nextId, fixtureData.businessId, nextChallenge.tokenHash, nextChallenge.expiresAt]
  );
  nextSetup.release();
  assert.equal((await claimVisit(nextChallenge.token)).status, "visit_too_soon");
});

after(async () => { await pool?.end(); });
