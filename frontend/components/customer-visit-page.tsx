"use client";

import { FormEvent, useEffect, useState } from "react";
import { Check, Gift, LoaderCircle, QrCode, Sparkles } from "lucide-react";

type VisitResult = {
  status: string;
  message?: string;
  stampsCount?: number;
  visitsRequired?: number;
  rewardsEarned?: number;
  rewardsAvailable?: number;
  discountPercent?: number;
};

export default function CustomerVisitPage() {
  const [challenge, setChallenge] = useState("");
  const [serial, setSerial] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<VisitResult | null>(null);

  useEffect(() => {
    setChallenge(new URLSearchParams(window.location.search).get("challenge") ?? "");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setResult(null);
    if (!challenge) {
      setError("Este QR no es válido. Pide al negocio que muestre uno nuevo.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/visit-claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ challenge, serial })
      });
      const data = await response.json();
      if (response.ok || data.status === "already_marked") setResult(data);
      else setError(data.message ?? data.error ?? "No pudimos marcar la visita.");
    } catch {
      setError("No pudimos conectar. Conserva tu tarjeta e inténtalo otra vez.");
    } finally {
      setBusy(false);
    }
  }

  const marked = result?.status === "visit_marked" || result?.status === "already_marked";
  const earned = result?.status === "visit_marked" && (result.rewardsEarned ?? 0) > 0;
  const alreadyMarked = result?.status === "already_marked";
  return <main className="customer-visit-page">
    <section className="customer-visit-card">
      <a className="visit-wordmark" href="/"><span className="brand-mark"><span /></span><span className="brand-name">luma<span>.</span></span></a>
      {!marked ? <>
        <div className="visit-symbol"><QrCode size={24} /></div>
        <span className="subpage-label">VISITA AL NEGOCIO</span>
        <h1>Un sello más<br />para tu premio.</h1>
        <p className="visit-intro">Escribe la serie de tu tarjeta. No necesitas crear una cuenta.</p>
        <form className="visit-form" onSubmit={submit}>
          <label className="field-label" htmlFor="visit-card-serial">Serie de tu tarjeta
            <input id="visit-card-serial" className="text-input" value={serial} onChange={(event) => setSerial(event.target.value.toUpperCase())} placeholder="LM-XXXXXXXXXX" autoComplete="off" required />
          </label>
          {error && <p className="claim-error" role="alert">{error}</p>}
          <button className="primary-button visit-submit" type="submit" disabled={busy || !challenge}>
            {busy ? <LoaderCircle className="spin" size={17} /> : <Check size={17} />}
            {busy ? "Marcando visita…" : "Marcar mi visita"}
          </button>
        </form>
        <div className="visit-privacy"><Sparkles size={15} /><span>El QR caduca en 60 segundos y esta tarjeta solo puede marcar una visita cada 12 horas.</span></div>
      </> : <div className="visit-success">
        <span className={`visit-success-icon ${earned ? "earned" : ""}`}>{earned ? <Gift size={26} /> : <Check size={26} />}</span>
        <span className="subpage-label">{earned ? "PREMIO DESBLOQUEADO" : alreadyMarked ? "VISITA YA REGISTRADA" : "VISITA REGISTRADA"}</span>
        <h1>{earned ? "¡Te lo ganaste!" : alreadyMarked ? "Ese sello ya cuenta." : "Gracias por volver."}</h1>
        {earned ? <p>Ya tienes un <strong>{result.discountPercent}% de descuento</strong> para tu próxima compra.</p> : <p>Tu progreso es <strong>{result.stampsCount} de {result.visitsRequired} sellos</strong>. Sigue sumando visitas para desbloquear tu premio.</p>}
        <div className="visit-stamp-row">{Array.from({ length: result.visitsRequired ?? 5 }, (_, index) => <span className={index < (result.stampsCount ?? 0) ? "stamp-collected" : ""} key={index}>{index < (result.stampsCount ?? 0) ? <Gift size={13} /> : <i />}</span>)}</div>
        {(result.rewardsAvailable ?? 0) > 0 && <p className="visit-rewards-saved">Premios disponibles para canjear: <strong>{result.rewardsAvailable}</strong></p>}
        <a className="secondary-button visit-done" href="/">Listo</a>
      </div>}
      <footer className="visit-footer">Tu tarjeta de fidelidad · Sin cuenta, sin complicaciones</footer>
    </section>
  </main>;
}
