"use client";

import { FormEvent, useState } from "react";
import { ArrowRight, Gift, LoaderCircle, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";

let firebaseEmulatorConnected = false;

export default function LoginPage({ demoAccounts = [], totpSecret, devTotpCode, firebaseConfig }: {
  demoAccounts?: Array<{ label: string; email: string; password: string }>;
  totpSecret?: string;
  devTotpCode?: string;
  firebaseConfig?: { apiKey: string; authDomain: string; projectId: string; appId: string; useEmulator?: boolean };
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [needsTotp, setNeedsTotp] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mfaEnrollment, setMfaEnrollment] = useState<{ user: any; secret: any; qrDataUrl: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
      setError("");
      setBusy(true);
      try {
      if (firebaseConfig) {
        if (mfaEnrollment) await enrollFirebaseTotp();
        else await signInWithFirebase();
        return;
      }
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, ...(totp ? { totp } : {}) })
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 401 && data.error?.includes("dos factores")) setNeedsTotp(true);
        throw new Error(data.error ?? "No pudimos iniciar sesión.");
      }
      window.sessionStorage.setItem("luma-authenticated", "true");
      window.sessionStorage.setItem("luma-auth-provider", "postgres");
      window.location.assign("/dashboard");
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "No pudimos conectar con el servicio.");
    } finally {
      setBusy(false);
    }
  }

  async function enrollFirebaseTotp() {
    if (!mfaEnrollment || !firebaseConfig) return;
    if (!/^\d{6}$/.test(totp)) throw new Error("Introduce el código de seis dígitos de tu app Authenticator.");
    const [{ getApp }, { getAuth, multiFactor, TotpMultiFactorGenerator, signOut }] = await Promise.all([
      import("firebase/app"), import("firebase/auth")
    ]);
    const auth = getAuth(getApp("luma-client"));
    const assertion = TotpMultiFactorGenerator.assertionForEnrollment(mfaEnrollment.secret, totp);
    await multiFactor(mfaEnrollment.user).enroll(assertion, "Luma Rewards");
    await signOut(auth);
    setMfaEnrollment(null);
    setNeedsTotp(true);
    setTotp("");
    setError("TOTP configurado. Inicia sesión de nuevo y confirma el código actual.");
  }

  async function signInWithFirebase() {
    if (!firebaseConfig) return;
    const [{ getApp, getApps, initializeApp }, {
      getAuth, signInWithEmailAndPassword, getMultiFactorResolver, TotpMultiFactorGenerator, connectAuthEmulator
    }] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
    const app = getApps().some((item) => item.name === "luma-client")
      ? getApp("luma-client")
      : initializeApp(firebaseConfig, "luma-client");
    const auth = getAuth(app);
    if (firebaseConfig.useEmulator && !firebaseEmulatorConnected) {
      connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      firebaseEmulatorConnected = true;
    }
    let credential;
    try {
      credential = await signInWithEmailAndPassword(auth, email, password);
    } catch (issue) {
      const mfaError = issue as { code?: string };
      if (mfaError.code !== "auth/multi-factor-auth-required") throw issue;
      setNeedsTotp(true);
      if (!totp) return;
      const resolver = getMultiFactorResolver(auth, issue as Parameters<typeof getMultiFactorResolver>[1]);
      const hint = resolver.hints.find((item) => item.factorId === TotpMultiFactorGenerator.FACTOR_ID);
      if (!hint) throw new Error("Esta cuenta necesita TOTP; contacta al administrador.");
      const assertion = TotpMultiFactorGenerator.assertionForSignIn(hint.uid, totp);
      credential = await resolver.resolveSignIn(assertion);
    }
    const tokenInfo = await credential.user.getIdTokenResult(true);
    const firebaseInfo = tokenInfo.claims.firebase as { sign_in_second_factor?: string } | undefined;
    const localTotpBypass = Boolean(devTotpCode && tokenInfo.claims.totpTestBypass === true);
    if (tokenInfo.claims.role === "admin" && !firebaseInfo?.sign_in_second_factor && !localTotpBypass) {
      try {
        const { multiFactor, TotpMultiFactorGenerator } = await import("firebase/auth");
        const secret = await TotpMultiFactorGenerator.generateSecret(await multiFactor(credential.user).getSession());
        const { default: QRCode } = await import("qrcode");
        const qrDataUrl = await QRCode.toDataURL(secret.generateQrCodeUrl(email, "Luma Rewards"), {
          errorCorrectionLevel: "H", margin: 2, width: 200
        });
        setNeedsTotp(false);
        setTotp("");
        setMfaEnrollment({ user: credential.user, secret, qrDataUrl });
        return;
      } catch {
        throw new Error("Activa Firebase Identity Platform y MFA TOTP para esta cuenta admin.");
      }
    }
    const idToken = await credential.user.getIdToken();
    const response = await fetch("/api/auth/firebase-session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ idToken })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "No pudimos iniciar la sesión Firebase.");
    window.sessionStorage.setItem("luma-authenticated", "true");
    window.sessionStorage.setItem("luma-auth-provider", "firebase");
    window.location.assign("/dashboard");
  }

  return <main className="login-page">
    <div className="login-layout">
      <section className="login-visual" aria-label="Programa de fidelidad de ejemplo">
        <a className="login-back" href="/">← Ver demostración</a>
        <div className="login-visual-content">
          <div className="login-wordmark"><span className="brand-mark"><span /></span><span className="brand-name">luma<span>.</span></span></div>
          <span className="login-kicker"><Sparkles size={14} /> FIDELIDAD QUE SE NOTA</span>
          <h2>Cada visita<br />te acerca a <em>algo bueno.</em></h2>
          <p>Convierte las visitas de tus clientes en una razón bonita para volver.</p>
          <div className="loyalty-visual-card">
            <div className="loyalty-card-head"><span className="loyalty-avatar">n</span><span><strong>CAFÉ NUBE</strong><small>TARJETA DE VISITAS</small></span><Gift size={19} /></div>
            <div className="loyalty-card-title">Un café más<br />cerca del premio.</div>
            <div className="loyalty-card-progress"><span>3 de 5 visitas</span><strong>10% de descuento</strong></div>
            <div className="loyalty-stamps" aria-label="Tres de cinco visitas registradas">
              {Array.from({ length: 5 }, (_, index) => <span className={index < 3 ? "earned" : ""} key={index}>{index < 3 ? <Gift size={14} /> : <i />}</span>)}
            </div>
            <div className="loyalty-card-footer"><span>Tu próxima compra sabe mejor.</span><span>•• 4821</span></div>
          </div>
          <div className="login-visual-note"><span className="visual-note-dot" /> Una visita. Un sello. Un motivo para volver.</div>
        </div>
        <span className="login-orbit orbit-one" /><span className="login-orbit orbit-two" />
      </section>
      <section className="claim-card login-card">
      <div className="claim-brand"><span className="brand-mark"><span /></span><span className="brand-name">luma<span>.</span></span></div>
      <span className="subpage-label">ESPACIO DE TRABAJO SEGURO</span>
      <h1>Qué gusto<br />tenerte de vuelta.</h1>
      <p className="claim-intro">Inicia sesión para gestionar tus tarjetas y tu cupo de emisión.</p>
      <form onSubmit={submit} className="login-form">
        <label className="field-label" htmlFor="login-email">Correo electrónico<input className="text-input" id="login-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <label className="field-label" htmlFor="login-password">Contraseña<input className="text-input" id="login-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        {(needsTotp || mfaEnrollment) && <label className="field-label" htmlFor="login-totp">{mfaEnrollment ? "Confirma el código de configuración" : "Código de autenticación"}<input className="text-input totp-input" id="login-totp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" value={totp} onChange={(event) => setTotp(event.target.value.replace(/\D/g, ""))} required /></label>}
        {mfaEnrollment && <div className="firebase-mfa-setup"><img src={mfaEnrollment.qrDataUrl} alt="QR para configurar la app Authenticator" /><span>Escanéalo con Authenticator, escribe el código y confirma.</span></div>}
        {error && <p className="claim-error" role="alert">{error}</p>}
        <button className="primary-button claim-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : mfaEnrollment ? <>Activar TOTP <ShieldCheck size={16} /></> : needsTotp ? <>Verificar código <ArrowRight size={16} /></> : <>Entrar a mi espacio <ArrowRight size={16} /></>}</button>
      </form>
      {demoAccounts.length > 0 && <section className="demo-accounts" aria-label="Cuentas de prueba locales">
        <div className="demo-accounts-heading"><span className="subpage-label">SOLO DESARROLLO LOCAL</span><span>Datos de prueba</span></div>
        <div className="demo-account-list">{demoAccounts.map((account) => <button type="button" className="demo-account" key={account.email} onClick={() => { setEmail(account.email); setPassword(account.password); setError(""); }}>
          <span className="demo-account-avatar">{account.label === "Administrador" ? "A" : "N"}</span><span><strong>{account.label}</strong><small>{account.email}</small></span><span className="demo-use">Usar</span>
        </button>)}</div>
        {devTotpCode && <p className="demo-totp-note">Código de prueba local para el admin: <code>{devTotpCode}</code>. Solo funciona en desarrollo.</p>}
        {!devTotpCode && totpSecret && <p className="demo-totp-note">El admin pide TOTP. Secreto local para Authenticator: <code>{totpSecret}</code></p>}
      </section>}
      <div className="claim-trust"><LockKeyhole size={15} /><span>Tu sesión está protegida y cifrada.</span></div>
      <div className="login-security"><ShieldCheck size={16} /><span>Las cuentas de administración requieren verificación en dos pasos.</span></div>
      <div className="claim-footer">Luma Rewards <span>·</span> Recompensas que se quedan contigo</div>
      </section>
    </div>
  </main>;
}
