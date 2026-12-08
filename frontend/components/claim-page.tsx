"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, ChevronLeft, Gift, LoaderCircle, LockKeyhole, ShieldCheck, Smartphone } from "lucide-react";

type Result = { status: string; message?: string; cardUrl?: string };

export default function ClaimPage() {
  const [token, setToken] = useState("");
  const [serial, setSerial] = useState("");
  const [phone, setPhone] = useState("");
  const [qr, setQr] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [manualMode, setManualMode] = useState(false);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("token") ?? "";
    setToken(value);
    if (value) QRCode.toDataURL(window.location.href, { errorCorrectionLevel: "H", margin: 1, width: 180 }).then(setQr).catch(() => undefined);
  }, []);

  async function submitClaim(kind: "token" | "serial") {
    setError("");
    setResult(null);
    setBusy(true);
    try {
      const response = await fetch("/api/claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(kind === "token" ? { token, phone } : { serial, phone })
      });
      const data = await response.json();
      if (response.ok || data.status === "already_registered") setResult(data);
      else setError(data.message ?? data.error ?? "No pudimos registrar la tarjeta. Inténtalo de nuevo.");
    } catch {
      setError("No pudimos conectar con el servicio. Comprueba tu conexión e inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="claim-page">
    <a className="claim-back" href="/"><ChevronLeft size={16} /> Volver a Luma</a>
    <section className="claim-card">
      <div className="claim-brand"><span className="brand-mark"><span /></span><span className="brand-name">luma<span>.</span></span></div>
      {!result ? <>
        <div className="claim-gift-icon"><Gift size={24} /></div>
        <span className="subpage-label">UNA RECOMPENSA TE ESPERA</span>
        <h1>Tu tarjeta,<br />a un toque.</h1>
        <p className="claim-intro">Regístrala sin crear una cuenta y guárdala en tu wallet cuando esté disponible.</p>
        {token && !manualMode ? <><form className="claim-token-form" onSubmit={(event) => { event.preventDefault(); submitClaim("token"); }}>
          <div className="claim-token-panel">
            {qr && <img src={qr} alt="Código QR de registro" />}
            <div><span>ENLACE DE REGISTRO</span><strong>Enlace seguro detectado</strong><small>Este código se puede usar una sola vez.</small></div>
          </div>
          <label className="field-label" htmlFor="claim-phone">Número de teléfono (internacional)<input id="claim-phone" className="text-input phone-input" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+34 600 000 000" required /></label>
          <p className="phone-privacy">Lo usamos solo para impedir tarjetas duplicadas en este negocio; guardamos una huella irreversible, no el número en claro.</p>
          <button className="primary-button claim-submit" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} Registrar tarjeta</button>
        </form><button className="manual-fallback" onClick={() => setManualMode(true)}>¿No funciona el QR o el NFC? Introduce el código de serie</button></> : <form onSubmit={(event) => { event.preventDefault(); submitClaim("serial"); }}>
          <label className="field-label" htmlFor="claim-serial">{token ? "Registro manual" : "¿No funciona el QR o el NFC?"}</label>
          <p className="serial-hint">Escribe el código de serie impreso junto al QR.</p>
          <input id="claim-serial" className="text-input serial-input" value={serial} onChange={(event) => setSerial(event.target.value.toUpperCase())} placeholder="LM-XXXXXXXXXX" autoComplete="off" required />
          <label className="field-label" htmlFor="manual-phone">Número de teléfono (internacional)<input id="manual-phone" className="text-input phone-input" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+34 600 000 000" required /></label>
          <p className="phone-privacy">Lo usamos solo para impedir tarjetas duplicadas en este negocio; guardamos una huella irreversible, no el número en claro.</p>
          <button type="submit" className="primary-button claim-submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />} Registrar mi tarjeta</button>
          {token && <button type="button" className="manual-fallback" onClick={() => setManualMode(false)}>Volver al registro QR</button>}
        </form>}
        {error && <p className="claim-error" role="alert">{error}</p>}
        <div className="claim-trust"><LockKeyhole size={15} /><span>No necesitas una cuenta para registrar tu tarjeta.</span></div>
      </> : result.status === "registered" ? <div className="claim-success">
        <span className="success-check"><Check size={26} /></span><span className="subpage-label">REGISTRO COMPLETADO</span><h1>Ya es tuya.</h1><p>Tu tarjeta digital está lista. Guarda esta página en la pantalla de inicio del móvil para volver a ella fácilmente.</p>
        {result.cardUrl && <a className="primary-button customer-card-open" href={result.cardUrl}><Smartphone size={17} /> Abrir mi tarjeta</a>}
        <div className="wallet-unavailable"><Smartphone size={21} /><div><strong>Funciona desde tu navegador</strong><small>En iPhone: Compartir → Añadir a pantalla de inicio. En Android: menú del navegador → Añadir a pantalla de inicio.</small></div></div>
      </div> : <div className="claim-success"><span className="success-check already"><ShieldCheck size={25} /></span><span className="subpage-label">TARJETA NO DISPONIBLE</span><h1>Este registro ya se utilizó.</h1><p>Por privacidad, no mostramos información de la tarjeta ni de su titular.</p><a href="/claim" className="secondary-button">Probar otro código</a></div>}
      <div className="claim-footer">Luma Rewards <span>·</span> Recompensas que se quedan contigo</div>
    </section>
  </main>;
}
