import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

function firebaseApp() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) {
    if (projectId && (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST)) {
      const existing = getApps().find((app) => app.name === "luma-server");
      return existing ?? initializeApp({ projectId, storageBucket: process.env.FIREBASE_STORAGE_BUCKET }, "luma-server");
    }
    throw new Error("Configura FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL y FIREBASE_PRIVATE_KEY en el entorno de servidor.");
  }
  const existing = getApps().find((app) => app.name === "luma-server");
  return existing ?? initializeApp({
    credential: cert({ projectId, clientEmail, privateKey }),
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET
  }, "luma-server");
}

export function getFirebaseAuth() {
  return getAuth(firebaseApp());
}

export function getFirestoreDb() {
  return getFirestore(firebaseApp());
}

export { FieldValue };

export function useFirebaseAuth() {
  return process.env.AUTH_PROVIDER === "firebase";
}

export function useFirestore() {
  return process.env.DATA_PROVIDER === "firebase";
}
