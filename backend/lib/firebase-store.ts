import { createHash, randomUUID } from "node:crypto";
import type { Session } from "@/lib/auth";
import { availableQuota, assertCanIssue, assertQuotaCanBeReduced } from "@/lib/domain";
import { calculateDiscount, calculateVisitProgress } from "@/lib/loyalty";
import { normalizeCustomerPhone } from "@/lib/customer-phone";
import { hashCustomerCardAccess, issueCustomerCardAccess } from "@/lib/customer-card-access";
import { getFirestoreDb, FieldValue } from "@/lib/firebase-admin";
import { issueRegistrationToken, makeClaimUrl, verifyRegistrationToken } from "@/lib/security";
import { issueVisitChallenge, makeVisitUrl, verifyVisitChallenge } from "@/lib/visit-challenge";
import { Timestamp } from "firebase-admin/firestore";
import type { DocumentData, DocumentReference } from "firebase-admin/firestore";

type BusinessInput = {
  name: string; slug: string; countryCode: string; currency: string; quota: number;
  visitsRequired: 5 | 10; discountPercent: number;
};

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function iso(value: unknown) {
  if (value && typeof (value as { toDate?: () => Date }).toDate === "function") {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  return value ? new Date(String(value)).toISOString() : new Date().toISOString();
}

function businessRef(id: string) {
  return getFirestoreDb().collection("businesses").doc(id);
}

function serialRef(serial: string) {
  return getFirestoreDb().collection("serialIndex").doc(hash(serial.trim().toUpperCase()));
}

function idempotencyRef(scope: string, key: string) {
  return getFirestoreDb().collection("idempotencyKeys").doc(hash(`${scope}:${key}`));
}

function quotaValues(data: DocumentData) {
  return {
    assigned: Number(data.assignedCount ?? 0),
    issued: Number(data.issuedCount ?? 0),
    reserved: Number(data.reservedCount ?? 0),
    returned: Number(data.returnedCount ?? 0)
  };
}

function requireBusiness(session: Session) {
  if (session.role !== "business" || !session.businessId) {
    throw new Error("Esta acción requiere una cuenta de negocio.");
  }
  return session.businessId;
}

export async function firebaseListBusinesses(session: Session) {
  const db = getFirestoreDb();
  const refs = session.role === "admin"
    ? await db.collection("businesses").orderBy("createdAt", "desc").limit(100).get()
    : await db.collection("businesses").doc(requireBusiness(session)).get().then((doc) => ({ docs: doc.exists ? [doc] : [] }));
  return refs.docs.map((doc) => {
    const data = doc.data()!;
    const quota = quotaValues(data);
    return {
      id: doc.id, name: data.name, slug: data.slug, active: Boolean(data.active),
      country_code: data.countryCode ?? "ES", currency: data.currency ?? "EUR",
      assigned: quota.assigned, issued: quota.issued - quota.returned,
      reserved: quota.reserved, returned: quota.returned, available: availableQuota(quota),
      registeredCount: Number(data.registeredCount ?? 0),
      totalVisits: Number(data.totalVisits ?? 0),
      totalRedemptions: Number(data.totalRedemptions ?? 0)
    };
  });
}

export async function firebaseCreateBusiness(session: Session, input: BusinessInput) {
  if (session.role !== "admin") throw new Error("Solo el administrador puede crear negocios.");
  const db = getFirestoreDb();
  const id = randomUUID();
  const business = db.collection("businesses").doc(id);
  const slugRef = db.collection("businessSlugs").doc(input.slug);
  const ledger = business.collection("quotaLedger").doc();
  const audit = db.collection("auditEvents").doc();
  const programVersion = {
    version: 1, visitsRequired: input.visitsRequired,
    discountPercent: input.discountPercent, createdAt: FieldValue.serverTimestamp()
  };
  await db.runTransaction(async (tx) => {
    if ((await tx.get(slugRef)).exists) throw new Error("Ese identificador de negocio ya está en uso.");
    tx.create(slugRef, { businessId: id });
    tx.create(business, {
      id, name: input.name, slug: input.slug, countryCode: input.countryCode.toUpperCase(),
      currency: input.currency.toUpperCase(), active: true,
      assignedCount: input.quota, issuedCount: 0, reservedCount: 0, returnedCount: 0,
      registeredCount: 0, totalVisits: 0, totalRedemptions: 0, rewardsPending: 0,
      rewardProgram: { version: 1, visitsRequired: input.visitsRequired, discountPercent: input.discountPercent },
      proximityCampaign: {
        enabled: false, message: "", promotion: "", startTime: "09:00", endTime: "21:00",
        timezone: "Europe/Madrid", maxPerDay: 1
      },
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
    });
    tx.create(business.collection("rewardProgramVersions").doc("1"), programVersion);
    if (input.quota > 0) tx.create(ledger, {
      movement: "allocation", quantity: input.quota, actorId: session.userId, createdAt: FieldValue.serverTimestamp()
    });
    tx.create(audit, {
      actorId: session.userId, businessId: id, action: "business.created",
      entityType: "business", entityId: id, metadata: { name: input.name, quota: input.quota },
      createdAt: FieldValue.serverTimestamp()
    });
  });
  return { id };
}

export async function firebaseAdjustQuota(session: Session, businessId: string, assigned: number, note?: string) {
  if (session.role !== "admin") throw new Error("Solo el administrador puede ajustar cupos.");
  const db = getFirestoreDb();
  const ref = businessRef(businessId);
  const ledgerRef = ref.collection("quotaLedger").doc();
  const auditRef = db.collection("auditEvents").doc();
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists) throw new Error("No encontramos ese negocio.");
    const data = snapshot.data()!;
    const quota = quotaValues(data);
    assertQuotaCanBeReduced(quota, assigned);
    const delta = assigned - quota.assigned;
    if (delta) {
      tx.update(ref, { assignedCount: assigned, updatedAt: FieldValue.serverTimestamp() });
      tx.create(ledgerRef, {
        movement: delta > 0 ? "adjustment_increase" : "adjustment_decrease",
        quantity: Math.abs(delta), actorId: session.userId, note: note ?? "Ajuste de cupo",
        createdAt: FieldValue.serverTimestamp()
      });
      tx.create(auditRef, {
        actorId: session.userId, businessId, action: "quota.adjusted",
        entityType: "quota_account", metadata: { previous: quota.assigned, assigned, delta, note: note ?? null },
        createdAt: FieldValue.serverTimestamp()
      });
    }
    return { assigned, available: assigned - quota.issued - quota.reserved + quota.returned };
  });
}

export async function firebaseIssueBatch(session: Session, quantity: number, idempotencyKey: string) {
  const businessId = requireBusiness(session);
  if (quantity > 500) throw new Error("El lote puede contener hasta 500 tarjetas.");
  const db = getFirestoreDb();
  const bRef = businessRef(businessId);
  const batchId = randomUUID();
  const batchRef = db.collection("issuanceBatches").doc(batchId);
  const idemRef = idempotencyRef(`issuance:${businessId}`, idempotencyKey);
  const actorId = session.userId;
  const reserveLedger = bRef.collection("quotaLedger").doc();

  const reserve = await db.runTransaction(async (tx) => {
    const [businessSnap, idemSnap] = await Promise.all([tx.get(bRef), tx.get(idemRef)]);
    if (idemSnap.exists) {
      const saved = idemSnap.data()!;
      if (saved.status === "issued") return { replayed: true, batchId: saved.batchId as string };
      throw new Error("Este lote está en proceso; vuelve a consultar en unos segundos.");
    }
    if (!businessSnap.exists || businessSnap.data()?.active !== true) throw new Error("El negocio no existe o está desactivado.");
    const data = businessSnap.data()!;
    const quota = quotaValues(data);
    assertCanIssue(quota, quantity);
    const reward = data.rewardProgram as { version: number; visitsRequired: 5 | 10; discountPercent: number } | undefined;
    if (!reward) throw new Error("Configura una tarjeta de fidelidad antes de emitir.");
    tx.update(bRef, { reservedCount: quota.reserved + quantity, updatedAt: FieldValue.serverTimestamp() });
    tx.create(batchRef, {
      id: batchId, businessId, businessName: data.name, quantity, createdBy: actorId,
      idempotencyKey, status: "pending", createdAt: FieldValue.serverTimestamp()
    });
    tx.create(idemRef, { status: "pending", batchId, quantity, createdAt: FieldValue.serverTimestamp() });
    tx.create(reserveLedger, { movement: "reservation", quantity, actorId, referenceId: batchId, createdAt: FieldValue.serverTimestamp() });
    tx.create(db.collection("auditEvents").doc(), {
      actorId, businessId, action: "cards.reserved", entityType: "issuance_batch",
      entityId: batchId, metadata: { quantity }, createdAt: FieldValue.serverTimestamp()
    });
    return { replayed: false, batchId, reward };
  });

  if (reserve.replayed) return { batchId: reserve.batchId, quantity, replayed: true };
  const reward = reserve.reward!;
  const cards: Array<{ id: string; serial: string; claimUrl: string }> = [];
  const createdRefs: DocumentReference[] = [];
  try {
    const writer = db.bulkWriter();
    const batchRefreshed = db.collection("issuanceBatches").doc(batchId);
    for (let index = 0; index < quantity; index += 1) {
      const id = randomUUID();
      const serial = `LM-${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`;
      const registration = issueRegistrationToken(id);
      const cardRef = db.collection("cards").doc(id);
      const serialMap = serialRef(serial);
      writer.create(cardRef, {
        id, businessId, batchId, serialCode: serial, status: "inactive",
        stampsCount: 0, visitsTotal: 0, rewardsAvailable: 0,
        rewardVersion: reward.version, visitsRequired: reward.visitsRequired,
        discountPercent: reward.discountPercent,
        registrationTokenHash: registration.tokenHash,
        registrationExpiresAt: registration.expiresAt,
        registrationConsumedAt: null, createdAt: FieldValue.serverTimestamp()
      });
      writer.create(serialMap, { cardId: id, businessId });
      createdRefs.push(cardRef, serialMap);
      cards.push({ id, serial, claimUrl: makeClaimUrl(registration.signedValue) });
    }
    await writer.close();

    await db.runTransaction(async (tx) => {
      const [businessSnap, pendingBatch] = await Promise.all([tx.get(bRef), tx.get(batchRefreshed)]);
      if (!businessSnap.exists || !pendingBatch.exists || pendingBatch.data()?.status !== "pending") {
        throw new Error("El lote perdió su reserva antes de completarse.");
      }
      const quota = quotaValues(businessSnap.data()!);
      tx.update(bRef, {
        reservedCount: Math.max(0, quota.reserved - quantity),
        issuedCount: quota.issued + quantity,
        updatedAt: FieldValue.serverTimestamp()
      });
      tx.update(batchRefreshed, { status: "issued", completedAt: FieldValue.serverTimestamp() });
      tx.update(idemRef, { status: "issued", completedAt: FieldValue.serverTimestamp() });
      tx.create(bRef.collection("quotaLedger").doc(), {
        movement: "issuance", quantity, actorId, referenceId: batchId, createdAt: FieldValue.serverTimestamp()
      });
      tx.create(db.collection("auditEvents").doc(), {
        actorId, businessId, action: "cards.issued", entityType: "issuance_batch",
        entityId: batchId, metadata: { quantity }, createdAt: FieldValue.serverTimestamp()
      });
    });
    return { batchId, quantity, cards, replayed: false };
  } catch (error) {
    const cleanup = db.bulkWriter();
    for (const ref of createdRefs) cleanup.delete(ref);
    await cleanup.close();
    await db.runTransaction(async (tx) => {
      const [businessSnap, batchSnap] = await Promise.all([tx.get(bRef), tx.get(batchRef)]);
      if (businessSnap.exists && batchSnap.exists && batchSnap.data()?.status === "pending") {
        const quota = quotaValues(businessSnap.data()!);
        tx.update(bRef, { reservedCount: Math.max(0, quota.reserved - quantity), updatedAt: FieldValue.serverTimestamp() });
        tx.update(batchRef, { status: "failed", failedAt: FieldValue.serverTimestamp() });
        tx.update(idemRef, { status: "failed", failedAt: FieldValue.serverTimestamp() });
      }
    });
    throw error;
  }
}

export async function firebaseListBatches(session: Session) {
  const db = getFirestoreDb();
  const query = session.role === "admin"
    ? db.collection("issuanceBatches").orderBy("createdAt", "desc").limit(50)
    : db.collection("issuanceBatches").where("businessId", "==", requireBusiness(session)).orderBy("createdAt", "desc").limit(50);
  const result = await query.get();
  return result.docs.filter((doc) => doc.data().status === "issued").map((doc) => {
    const data = doc.data();
    return { id: doc.id, name: `${data.businessName} · Tarjeta de fidelidad`, amount: Number(data.quantity), createdAt: iso(data.completedAt ?? data.createdAt) };
  });
}

export async function firebaseListCards(session: Session) {
  const db = getFirestoreDb();
  const query = session.role === "admin"
    ? db.collection("cards").orderBy("createdAt", "desc").limit(200)
    : db.collection("cards").where("businessId", "==", requireBusiness(session)).orderBy("createdAt", "desc").limit(200);
  const result = await query.get();
  const batches = new Map<string, DocumentData>();
  const ids = [...new Set(result.docs.map((doc) => doc.data().batchId as string))];
  if (ids.length) {
    const batchDocs = await db.getAll(...ids.map((id) => db.collection("issuanceBatches").doc(id)));
    batchDocs.forEach((doc) => { if (doc.exists) batches.set(doc.id, doc.data()!); });
  }
  const businessIds = [...new Set(result.docs.map((doc) => doc.data().businessId as string))];
  const businesses = new Map<string, string>();
  if (businessIds.length) {
    const businessDocs = await db.getAll(...businessIds.map((id) => businessRef(id)));
    businessDocs.forEach((doc) => { if (doc.exists) businesses.set(doc.id, String(doc.data()?.name)); });
  }
  return result.docs.filter((doc) => batches.get(String(doc.data().batchId))?.status === "issued").map((doc) => {
    const data = doc.data();
    return {
      serial: data.serialCode, status: data.status, stampsCount: Number(data.stampsCount),
      visitsRequired: Number(data.visitsRequired), visitsTotal: Number(data.visitsTotal),
      rewardsAvailable: Number(data.rewardsAvailable), discountPercent: Number(data.discountPercent),
      createdAt: iso(data.createdAt), businessName: businesses.get(String(data.businessId)) ?? ""
    };
  });
}

export async function firebaseDashboardSummary(session: Session) {
  const businesses = await firebaseListBusinesses(session);
  return businesses.reduce((summary, business) => ({
    issued: summary.issued + Number(business.issued),
    available: summary.available + Number(business.available),
    activeBusinesses: summary.activeBusinesses + (business.active ? 1 : 0),
    registrations: summary.registrations + Number(business.registeredCount ?? 0),
    visits: summary.visits + Number(business.totalVisits ?? 0),
    redemptions: summary.redemptions + Number(business.totalRedemptions ?? 0)
  }), { issued: 0, available: 0, activeBusinesses: 0, registrations: 0, visits: 0, redemptions: 0 });
}

export async function firebaseGetRewardProgram(session: Session) {
  const businessId = requireBusiness(session);
  const snap = await businessRef(businessId).get();
  if (!snap.exists) throw new Error("No encontramos ese negocio.");
  const rule = snap.data()?.rewardProgram;
  if (!rule) throw new Error("Configura un programa de fidelidad.");
  return { version: Number(rule.version), visitsRequired: Number(rule.visitsRequired), discountPercent: Number(rule.discountPercent) };
}

export async function firebaseSetRewardProgram(session: Session, visitsRequired: 5 | 10, discountPercent: number) {
  const businessId = requireBusiness(session);
  if (![5, 10].includes(visitsRequired) || discountPercent < 1 || discountPercent > 100) {
    throw new Error("Elige 5 o 10 sellos y un descuento entre 1% y 100%.");
  }
  const db = getFirestoreDb();
  const ref = businessRef(businessId);
  const auditRef = db.collection("auditEvents").doc();
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    if (!snapshot.exists || snapshot.data()?.active !== true) throw new Error("El negocio no existe o está desactivado.");
    const current = snapshot.data()?.rewardProgram ?? { version: 0 };
    if (Number(current.visitsRequired) === visitsRequired && Number(current.discountPercent) === discountPercent) {
      return { version: Number(current.version), visitsRequired, discountPercent, unchanged: true };
    }
    const version = Number(current.version ?? 0) + 1;
    const rule = { version, visitsRequired, discountPercent, createdAt: FieldValue.serverTimestamp(), createdBy: session.userId };
    tx.update(ref, { rewardProgram: { version, visitsRequired, discountPercent }, updatedAt: FieldValue.serverTimestamp() });
    tx.create(ref.collection("rewardProgramVersions").doc(String(version)), rule);
    tx.create(auditRef, {
      actorId: session.userId, businessId, action: "loyalty.program_version_created",
      entityType: "reward_program", entityId: businessId,
      metadata: { version, visitsRequired, discountPercent }, createdAt: FieldValue.serverTimestamp()
    });
    return { version, visitsRequired, discountPercent };
  });
}

export async function firebaseClaimCard(input: { token?: string; serial?: string; phone: string }) {
  const db = getFirestoreDb();
  const phone = normalizeCustomerPhone(input.phone);
  let cardId: string | null = null;
  let tokenHash: string | null = null;
  if (input.token) {
    const verified = verifyRegistrationToken(input.token);
    if (!verified) throw new Error("El enlace de registro no es válido o ha vencido.");
    cardId = verified.cardId;
    tokenHash = verified.tokenHash;
  }
  return db.runTransaction(async (tx) => {
    let ref: FirebaseFirestore.DocumentReference;
    if (cardId) ref = db.collection("cards").doc(cardId);
    else {
      const serial = input.serial?.trim().toUpperCase() ?? "";
      if (!/^LM-[A-Z0-9]{10}$/.test(serial)) throw new Error("Revisa el código de serie e inténtalo de nuevo.");
      const index = await tx.get(serialRef(serial));
      if (!index.exists) return { status: "already_registered", message: "Esta tarjeta ya fue registrada." };
      cardId = String(index.data()?.cardId);
      ref = db.collection("cards").doc(cardId);
    }
    const cardSnap = await tx.get(ref);
    if (!cardSnap.exists) return { status: "already_registered", message: "Esta tarjeta ya fue registrada." };
    const card = cardSnap.data()!;
    const batch = await tx.get(db.collection("issuanceBatches").doc(String(card.batchId)));
    if (batch.data()?.status !== "issued" || card.status !== "inactive") {
      return { status: "already_registered", message: "Esta tarjeta ya fue registrada." };
    }
    if (new Date(iso(card.registrationExpiresAt)).getTime() <= Date.now() || card.registrationConsumedAt
      || (tokenHash && card.registrationTokenHash !== tokenHash)) {
      return { status: "already_registered", message: "Esta tarjeta ya fue registrada." };
    }
    const business = businessRef(String(card.businessId));
    const businessSnap = await tx.get(business);
    if (!businessSnap.exists || businessSnap.data()?.active !== true) {
      return { status: "unavailable", message: "Esta tarjeta no está disponible para registro." };
    }
    const phoneIndexRef = db.collection("customerPhoneIndex").doc(hash(`${card.businessId}:${phone.phoneHash}`));
    const phoneIndex = await tx.get(phoneIndexRef);
    if (phoneIndex.exists && phoneIndex.data()?.cardId !== ref.id) {
      return { status: "duplicate_phone", message: "Ya existe una tarjeta de fidelidad para este número en el negocio." };
    }
    tx.set(phoneIndexRef, { businessId: card.businessId, cardId: ref.id, last4: phone.last4, createdAt: FieldValue.serverTimestamp() });
    const cardAccess = issueCustomerCardAccess();
    const cardAccessRef = db.collection("customerCardTokens").doc(cardAccess.tokenHash);
    tx.create(cardAccessRef, { cardId: ref.id, tokenHash: cardAccess.tokenHash, createdAt: FieldValue.serverTimestamp() });
    tx.update(ref, {
      status: "active", activatedAt: FieldValue.serverTimestamp(), registrationConsumedAt: FieldValue.serverTimestamp(),
      customerPhoneHash: phone.phoneHash, customerPhoneLast4: phone.last4
    });
    tx.update(business, { registeredCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() });
    tx.create(db.collection("auditEvents").doc(), {
      businessId: card.businessId, action: "card.claimed", entityType: "card", entityId: ref.id,
      metadata: { method: input.token ? "qr" : "manual" }, createdAt: FieldValue.serverTimestamp()
    });
    return { status: "registered", cardAccessToken: cardAccess.token };
  });
}

export async function firebaseGetCustomerCard(accessToken: string) {
  const db = getFirestoreDb();
  let tokenHash: string;
  try { tokenHash = hashCustomerCardAccess(accessToken); }
  catch { return null; }
  const tokenSnap = await db.collection("customerCardTokens").doc(tokenHash).get();
  if (!tokenSnap.exists || tokenSnap.data()?.revokedAt) return null;
  const cardSnap = await db.collection("cards").doc(String(tokenSnap.data()?.cardId)).get();
  if (!cardSnap.exists || cardSnap.data()?.status !== "active") return null;
  const card = cardSnap.data()!;
  const batchSnap = await db.collection("issuanceBatches").doc(String(card.batchId)).get();
  if (batchSnap.data()?.status !== "issued") return null;
  const businessSnap = await businessRef(String(card.businessId)).get();
  if (!businessSnap.exists) return null;
  const business = businessSnap.data()!;
  return {
    businessName: business.name,
    serial: card.serialCode,
    stampsCount: Number(card.stampsCount),
    visitsRequired: Number(card.visitsRequired),
    visitsTotal: Number(card.visitsTotal),
    rewardsAvailable: Number(card.rewardsAvailable),
    discountPercent: Number(card.discountPercent),
    expiresAt: card.expiresAt ? iso(card.expiresAt) : null,
    backgroundColor: business.cardBackgroundColor ?? "#173f35"
  };
}

export async function firebaseRegisterVisit(session: Session, serial: string, idempotencyKey: string) {
  const businessId = requireBusiness(session);
  const db = getFirestoreDb();
  const serialCode = serial.trim().toUpperCase();
  const idem = idempotencyRef(`visit:${businessId}`, idempotencyKey);
  return db.runTransaction(async (tx) => {
    const idemSnap = await tx.get(idem);
    if (idemSnap.exists) return { ...idemSnap.data(), replayed: true };
    const index = await tx.get(serialRef(serialCode));
    if (!index.exists || index.data()?.businessId !== businessId) throw new Error("No se encontró una tarjeta activa para este negocio.");
    const ref = db.collection("cards").doc(String(index.data()?.cardId));
    const [cardSnap, businessSnap] = await Promise.all([tx.get(ref), tx.get(businessRef(businessId))]);
    if (!cardSnap.exists || cardSnap.data()?.status !== "active" || !businessSnap.exists || businessSnap.data()?.active !== true) {
      throw new Error("No se encontró una tarjeta activa para este negocio.");
    }
    const card = cardSnap.data()!;
    const progress = calculateVisitProgress(Number(card.stampsCount), Number(card.visitsRequired));
    const visitsTotal = Number(card.visitsTotal) + 1;
    const rewardsAvailable = Number(card.rewardsAvailable) + progress.rewardsEarned;
    const result = {
      status: "visit_recorded", replayed: false, visitsTotal, stampsCount: progress.stampsAfter,
      rewardsEarned: progress.rewardsEarned, rewardsAvailable, discountPercent: Number(card.discountPercent)
    };
    tx.update(ref, {
      stampsCount: progress.stampsAfter, visitsTotal, rewardsAvailable,
      lastVisitAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
    });
    tx.update(businessRef(businessId), {
      totalVisits: FieldValue.increment(1), rewardsPending: FieldValue.increment(progress.rewardsEarned),
      updatedAt: FieldValue.serverTimestamp()
    });
    tx.create(db.collection("cardVisits").doc(), {
      businessId, cardId: ref.id, actorId: session.userId, idempotencyKey,
      visitNumber: visitsTotal, stampsAfter: progress.stampsAfter, rewardsEarned: progress.rewardsEarned,
      source: "business", createdAt: FieldValue.serverTimestamp()
    });
    tx.create(idem, result);
    tx.create(db.collection("auditEvents").doc(), {
      actorId: session.userId, businessId, action: "loyalty.visit_recorded", entityType: "card",
      entityId: ref.id, metadata: result, createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
}

export async function firebaseRedeemReward(session: Session, input: { serial: string; purchaseAmountMinor: number; idempotencyKey: string }) {
  const businessId = requireBusiness(session);
  const db = getFirestoreDb();
  const idem = idempotencyRef(`redeem:${businessId}`, input.idempotencyKey);
  return db.runTransaction(async (tx) => {
    const idemSnap = await tx.get(idem);
    if (idemSnap.exists) return { ...idemSnap.data(), replayed: true };
    const serial = input.serial.trim().toUpperCase();
    const index = await tx.get(serialRef(serial));
    if (!index.exists || index.data()?.businessId !== businessId) throw new Error("No se encontró una tarjeta activa para este negocio.");
    const ref = db.collection("cards").doc(String(index.data()?.cardId));
    const [cardSnap, businessSnap] = await Promise.all([tx.get(ref), tx.get(businessRef(businessId))]);
    if (!cardSnap.exists || cardSnap.data()?.status !== "active" || !businessSnap.exists || businessSnap.data()?.active !== true) {
      throw new Error("No se encontró una tarjeta activa para este negocio.");
    }
    const card = cardSnap.data()!;
    if (Number(card.rewardsAvailable) < 1) throw new Error("Esta tarjeta aún no tiene un descuento disponible.");
    const discountPercent = Number(card.discountPercent);
    const discountMinor = calculateDiscount(input.purchaseAmountMinor, discountPercent);
    const rewardsAvailable = Number(card.rewardsAvailable) - 1;
    const result = { status: "reward_redeemed", replayed: false, discountMinor, purchaseAmountMinor: input.purchaseAmountMinor, discountPercent, rewardsAvailable };
    tx.update(ref, { rewardsAvailable, updatedAt: FieldValue.serverTimestamp() });
    tx.update(businessRef(businessId), {
      totalRedemptions: FieldValue.increment(1), rewardsPending: FieldValue.increment(-1),
      updatedAt: FieldValue.serverTimestamp()
    });
    tx.create(db.collection("redemptions").doc(), {
      businessId, cardId: ref.id, actorId: session.userId, amountMinor: discountMinor,
      purchaseAmountMinor: input.purchaseAmountMinor, discountPercent,
      idempotencyKey: input.idempotencyKey, createdAt: FieldValue.serverTimestamp()
    });
    tx.create(idem, result);
    tx.create(db.collection("auditEvents").doc(), {
      actorId: session.userId, businessId, action: "loyalty.reward_redeemed", entityType: "card",
      entityId: ref.id, metadata: result, createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
}

export async function firebaseCheckRateLimit(scope: string, identity: string, limit: number, windowSeconds: number) {
  const db = getFirestoreDb();
  const ref = db.collection("rateLimits").doc(hash(`${scope}:${identity}`));
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    const data = snapshot.data();
    const windowStartedAt = Number(data?.windowStartedAt ?? now);
    const count = now - windowStartedAt >= windowSeconds * 1000 ? 0 : Number(data?.count ?? 0);
    const next = count + 1;
    tx.set(ref, { windowStartedAt: next === 1 ? now : windowStartedAt, count: next, updatedAt: FieldValue.serverTimestamp() });
    return next <= limit;
  });
}

export async function firebaseCreateVisitChallenge(session: Session) {
  const businessId = requireBusiness(session);
  const db = getFirestoreDb();
  const challengeId = randomUUID();
  const signed = issueVisitChallenge(challengeId);
  const ref = db.collection("visitChallenges").doc(challengeId);
  await db.runTransaction(async (tx) => {
    const business = await tx.get(businessRef(businessId));
    if (!business.exists || business.data()?.active !== true) throw new Error("El negocio no está activo.");
    tx.create(ref, {
      businessId, tokenHash: signed.tokenHash, expiresAt: signed.expiresAt,
      createdBy: session.userId, createdAt: FieldValue.serverTimestamp()
    });
    tx.create(db.collection("auditEvents").doc(), {
      actorId: session.userId, businessId, action: "loyalty.visit_qr_created",
      entityType: "visit_challenge", entityId: challengeId, metadata: { expiresAt: signed.expiresAt.toISOString() },
      createdAt: FieldValue.serverTimestamp()
    });
  });
  return { url: makeVisitUrl(signed.token), expiresAt: signed.expiresAt.toISOString(), expiresInSeconds: 60 };
}

export async function firebaseClaimVisitByChallenge(input: { token: string; serial: string }) {
  const verified = verifyVisitChallenge(input.token);
  if (!verified) return { status: "expired", message: "Este QR de visita venció. Pide al negocio que muestre uno nuevo." };
  const db = getFirestoreDb();
  const challengeRef = db.collection("visitChallenges").doc(verified.challengeId);
  const serial = input.serial.trim().toUpperCase();
  const indexRef = serialRef(serial);
  return db.runTransaction(async (tx) => {
    const [challengeSnap, indexSnap] = await Promise.all([tx.get(challengeRef), tx.get(indexRef)]);
    if (!challengeSnap.exists || challengeSnap.data()?.tokenHash !== verified.tokenHash
      || new Date(iso(challengeSnap.data()?.expiresAt)).getTime() <= Date.now()) {
      return { status: "expired", message: "Este QR de visita venció. Pide al negocio que muestre uno nuevo." };
    }
    if (!indexSnap.exists || indexSnap.data()?.businessId !== challengeSnap.data()?.businessId) {
      return { status: "card_unavailable", message: "No encontramos una tarjeta activa para este negocio. Revisa la serie e inténtalo otra vez." };
    }
    const cardRef = db.collection("cards").doc(String(indexSnap.data()?.cardId));
    const businessRefForCard = businessRef(String(challengeSnap.data()?.businessId));
    const useRef = db.collection("visitChallengeUses").doc(hash(`${challengeRef.id}:${cardRef.id}`));
    const [cardSnap, businessSnap, usedSnap] = await Promise.all([tx.get(cardRef), tx.get(businessRefForCard), tx.get(useRef)]);
    if (!cardSnap.exists || cardSnap.data()?.status !== "active" || !businessSnap.exists || businessSnap.data()?.active !== true) {
      return { status: "card_unavailable", message: "No encontramos una tarjeta activa para este negocio. Revisa la serie e inténtalo otra vez." };
    }
    const card = cardSnap.data()!;
    if (usedSnap.exists) {
      return {
        status: "already_marked", message: "Esta visita ya quedó marcada en tu tarjeta.",
        stampsCount: Number(card.stampsCount), visitsRequired: Number(card.visitsRequired),
        rewardsAvailable: Number(card.rewardsAvailable), discountPercent: Number(card.discountPercent)
      };
    }
    const lastQrVisit = card.lastCustomerQrAt ? new Date(iso(card.lastCustomerQrAt)).getTime() : 0;
    if (lastQrVisit > Date.now() - 12 * 60 * 60 * 1000) {
      return { status: "visit_too_soon", message: "Ya registraste una visita recientemente. Vuelve a marcarla en tu próxima visita al negocio." };
    }
    const progress = calculateVisitProgress(Number(card.stampsCount), Number(card.visitsRequired));
    const visitsTotal = Number(card.visitsTotal) + 1;
    const rewardsAvailable = Number(card.rewardsAvailable) + progress.rewardsEarned;
    const result = {
      status: "visit_marked", visitsTotal, stampsCount: progress.stampsAfter,
      visitsRequired: Number(card.visitsRequired), rewardsEarned: progress.rewardsEarned,
      rewardsAvailable, discountPercent: Number(card.discountPercent)
    };
    tx.create(useRef, { challengeId: challengeRef.id, cardId: cardRef.id, createdAt: FieldValue.serverTimestamp() });
    tx.update(cardRef, {
      stampsCount: progress.stampsAfter, visitsTotal, rewardsAvailable,
      lastCustomerQrAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
    });
    tx.update(businessRefForCard, {
      totalVisits: FieldValue.increment(1), rewardsPending: FieldValue.increment(progress.rewardsEarned),
      updatedAt: FieldValue.serverTimestamp()
    });
    tx.create(db.collection("cardVisits").doc(), {
      businessId: challengeSnap.data()?.businessId, cardId: cardRef.id,
      idempotencyKey: `visit-qr:${challengeRef.id}:${cardRef.id}`,
      visitNumber: visitsTotal, stampsAfter: progress.stampsAfter,
      rewardsEarned: progress.rewardsEarned, source: "customer_qr",
      challengeId: challengeRef.id, createdAt: FieldValue.serverTimestamp()
    });
    tx.create(db.collection("auditEvents").doc(), {
      businessId: challengeSnap.data()?.businessId, action: "loyalty.visit_qr_claimed",
      entityType: "card", entityId: cardRef.id, metadata: result,
      createdAt: FieldValue.serverTimestamp()
    });
    return result;
  });
}

export async function firebaseListLocations(session: Session) {
  const businessId = requireBusiness(session);
  const ref = businessRef(businessId);
  const [businessSnap, locationsSnap] = await Promise.all([
    ref.get(),
    ref.collection("locations").orderBy("createdAt", "asc").limit(50).get()
  ]);
  if (!businessSnap.exists) throw new Error("No encontramos ese negocio.");
  const campaign = businessSnap.data()?.proximityCampaign ?? {};
  return {
    locations: locationsSnap.docs.map((doc) => {
      const data = doc.data();
      return {
        id: doc.id, name: data.name, address: data.address, latitude: Number(data.latitude),
        longitude: Number(data.longitude), radiusMeters: Number(data.radiusMeters), active: Boolean(data.active)
      };
    }),
    campaign: {
      enabled: Boolean(campaign.enabled), message: String(campaign.message ?? ""),
      promotion: String(campaign.promotion ?? ""), startTime: String(campaign.startTime ?? "09:00"),
      endTime: String(campaign.endTime ?? "21:00"), timezone: String(campaign.timezone ?? "Europe/Madrid"),
      maxPerDay: Number(campaign.maxPerDay ?? 1)
    }
  };
}

export async function firebaseSaveLocations(session: Session, input: {
  location?: {
    id?: string; name: string; address: string; latitude: number; longitude: number;
    radiusMeters: number; active: boolean;
  };
  campaign: {
    enabled: boolean; message: string; promotion: string; startTime: string;
    endTime: string; timezone: string; maxPerDay: number;
  };
}) {
  const businessId = requireBusiness(session);
  const db = getFirestoreDb();
  const bRef = businessRef(businessId);
  const locationId = input.location?.id ?? (input.location ? randomUUID() : null);
  const locRef = locationId ? bRef.collection("locations").doc(locationId) : null;
  const auditRef = db.collection("auditEvents").doc();
  await db.runTransaction(async (tx) => {
    const business = await tx.get(bRef);
    if (!business.exists || business.data()?.active !== true) throw new Error("El negocio no está activo.");
    if (locRef && input.location) {
      const locationData: Record<string, unknown> = {
        ...input.location, updatedAt: FieldValue.serverTimestamp()
      };
      if (!input.location.id) locationData.createdAt = FieldValue.serverTimestamp();
      tx.set(locRef, locationData, { merge: true });
    }
    tx.update(bRef, {
      proximityCampaign: { ...input.campaign, updatedAt: FieldValue.serverTimestamp() },
      updatedAt: FieldValue.serverTimestamp()
    });
    tx.create(auditRef, {
      actorId: session.userId, businessId, action: "location.proximity_configured",
      entityType: "business_location", entityId: locationId,
      metadata: { locationChanged: Boolean(locRef), campaignEnabled: input.campaign.enabled, radiusMeters: input.location?.radiusMeters },
      createdAt: FieldValue.serverTimestamp()
    });
  });
  return { ok: true, locationId };
}

export async function firebaseRecoverPendingBatches(olderThanSeconds = 600, limit = 20) {
  const db = getFirestoreDb();
  const cutoff = Timestamp.fromMillis(Date.now() - olderThanSeconds * 1000);
  const pending = await db.collection("issuanceBatches")
    .where("status", "==", "pending")
    .where("createdAt", "<", cutoff)
    .orderBy("createdAt", "asc")
    .limit(limit)
    .get();
  let recovered = 0;
  for (const batchSnap of pending.docs) {
    const data = batchSnap.data();
    const businessId = String(data.businessId);
    const quantity = Number(data.quantity);
    const bRef = businessRef(businessId);
    const batchRef = batchSnap.ref;
    const idemRef = idempotencyRef(`issuance:${businessId}`, String(data.idempotencyKey));
    const claimed = await db.runTransaction(async (tx) => {
      const [currentBatch, business] = await Promise.all([tx.get(batchRef), tx.get(bRef)]);
      if (!currentBatch.exists || currentBatch.data()?.status !== "pending" || !business.exists) return false;
      const quota = quotaValues(business.data()!);
      tx.update(bRef, {
        reservedCount: Math.max(0, quota.reserved - quantity),
        updatedAt: FieldValue.serverTimestamp()
      });
      tx.update(batchRef, { status: "failed", failedAt: FieldValue.serverTimestamp(), failureReason: "reservation_timeout" });
      tx.set(idemRef, { status: "failed", batchId: batchRef.id, failedAt: FieldValue.serverTimestamp() }, { merge: true });
      tx.create(bRef.collection("quotaLedger").doc(), {
        movement: "release", quantity, referenceId: batchRef.id,
        note: "Reserva liberada por timeout", createdAt: FieldValue.serverTimestamp()
      });
      tx.create(db.collection("auditEvents").doc(), {
        businessId, action: "cards.batch_failed", entityType: "issuance_batch", entityId: batchRef.id,
        metadata: { quantity, reason: "reservation_timeout" }, createdAt: FieldValue.serverTimestamp()
      });
      return true;
    });
    if (!claimed) continue;
    const partialCards = await db.collection("cards").where("batchId", "==", batchRef.id).limit(500).get();
    const writer = db.bulkWriter();
    for (const card of partialCards.docs) {
      writer.delete(card.ref);
      writer.delete(serialRef(String(card.data().serialCode)));
    }
    await writer.close();
    recovered += 1;
  }
  return { recovered };
}
