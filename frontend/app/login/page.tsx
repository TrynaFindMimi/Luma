import LoginPage from "@/components/login-page";

export default function Login() {
  const firebaseConfig = process.env.AUTH_PROVIDER === "firebase"
    ? {
        apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
        authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
        projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
        appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
        useEmulator: process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATOR === "true"
      }
    : undefined;
  const demoAccounts = process.env.NODE_ENV === "development" ? [
    { label: "Administrador", email: process.env.BOOTSTRAP_ADMIN_EMAIL, password: process.env.BOOTSTRAP_ADMIN_PASSWORD },
    { label: "Negocio", email: process.env.BOOTSTRAP_BUSINESS_EMAIL, password: process.env.BOOTSTRAP_BUSINESS_PASSWORD }
  ].filter((account) => account.email && account.password) as Array<{ label: string; email: string; password: string }> : [];
  return <LoginPage
    demoAccounts={demoAccounts}
    totpSecret={process.env.NODE_ENV === "development" && process.env.AUTH_PROVIDER !== "firebase" ? process.env.BOOTSTRAP_ADMIN_TOTP_SECRET : undefined}
    devTotpCode={process.env.NODE_ENV === "development" ? process.env.DEV_ADMIN_TOTP_CODE : undefined}
    firebaseConfig={firebaseConfig}
  />;
}
