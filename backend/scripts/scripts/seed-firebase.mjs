import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

if (process.env.NODE_ENV === "production") throw new Error("No se crean cuentas temporales en producción.");
if (process.env.ALLOW_FIREBASE_TEST_SEED !== "1") {
  throw new Error("Para crear cuentas en el proyecto Firebase, confirma ALLOW_FIREBASE_TEST_SEED=1 en el entorno local.");
}
const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST);
if (!projectId || (!emulator && (!clientEmail || !privateKey))) throw new Error("Faltan credenciales server-side de Firebase.");

const app = initializeApp(emulator
  ? { projectId }
  : { credential: cert({ projectId, clientEmail, privateKey }) }, "luma-seed");
const auth = getAuth(app);
const db = getFirestore(app);

async function ensureUser(email, password, claims) {
  let user;
  try { user = await auth.getUserByEmail(email); }
  catch { user = await auth.createUser({ email, password, emailVerified: true, disabled: false }); }
  await auth.setCustomUserClaims(user.uid, claims);
  return user;
}

const businessId = "cafe-nube";
const admin = await ensureUser(process.env.BOOTSTRAP_ADMIN_EMAIL, process.env.BOOTSTRAP_ADMIN_PASSWORD, {
  role: "admin", totpTestBypass: true
});
const businessUser = await ensureUser(process.env.BOOTSTRAP_BUSINESS_EMAIL, process.env.BOOTSTRAP_BUSINESS_PASSWORD, {
  role: "business", businessId
});
const businessRef = db.collection("businesses").doc(businessId);
const batch = db.batch();
batch.set(businessRef, {
  id: businessId, name: "Café Nube", slug: "cafe-nube",
  countryCode: "ES", currency: "EUR", active: true,
  assignedCount: 5, issuedCount: 0, reservedCount: 0, returnedCount: 0,
  registeredCount: 0, totalVisits: 0, totalRedemptions: 0, rewardsPending: 0,
  rewardProgram: { version: 1, visitsRequired: 5, discountPercent: 10 },
  proximityCampaign: {
    enabled: false, message: "", promotion: "", startTime: "09:00", endTime: "21:00",
    timezone: "Europe/Madrid", maxPerDay: 1
  },
  createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp()
}, { merge: true });
batch.set(db.collection("businessSlugs").doc("cafe-nube"), { businessId });
batch.set(businessRef.collection("rewardProgramVersions").doc("1"), {
  version: 1, visitsRequired: 5, discountPercent: 10, createdAt: FieldValue.serverTimestamp()
}, { merge: true });
batch.set(businessRef.collection("quotaLedger").doc("bootstrap-allocation"), {
  movement: "allocation", quantity: 5, actorId: admin.uid, note: "Cupo temporal de prueba",
  createdAt: FieldValue.serverTimestamp()
});
batch.set(db.collection("auditEvents").doc(), {
  actorId: admin.uid, businessId, action: "bootstrap.test_accounts_created",
  entityType: "business", entityId: businessId, metadata: { businessUid: businessUser.uid },
  createdAt: FieldValue.serverTimestamp()
});
await batch.commit();
console.log("Cuentas Firebase temporales listas; Café Nube tiene 5 por emitir y 0 emitidas.");
