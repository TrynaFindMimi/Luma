"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Gift, Home, LoaderCircle, QrCode, Sparkles } from "lucide-react";

type CustomerCard = {
  businessName: string;
  serial: string;
  status: string;
  stampsCount: number;
  visitsRequired: number;
  visitsTotal: number;
  rewardsAvailable: number;
  discountPercent: number;
  expiresAt: string | null;
  backgroundColor: string;
};

export default function CustomerCardPage() {
  const [access, setAccess] = useState("");
  const [card, setCard] = useState<CustomerCard | null>(null);
  const [qr, setQr] = useState("");
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [isApple, setIsApple] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("access") ?? "";
    setAccess(token);
    setIsApple(/iphone|ipad|ipod/i.test(window.navigator.userAgent));
    if (!token) {
      setError("No encontramos el acceso a tu tarjeta. Vuelve a escanear el QR de registro.");
      return;
    }
    const manifest = document.createElement("link");
    manifest.rel = "manifest";
    manifest.href = `/api/customer-card/manifest?access=${encodeURIComponent(token)}`;
    document.head.appendChild(manifest);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    fetch(`/api/customer-card?access=${encodeURIComponent(token)}`, { cache: "no-store", referrerPolicy: "no-referrer" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "No pudimos abrir la tarjeta.");
        setCard(data);
      })
      .catch((issue) => setError(issue instanceof Error ? issue.message : "No pudimos abrir la tarjeta."));
    return () => { document.head.removeChild(manifest); };
  }, []);

  useEffect(() => {
    if (!card) return;
    QRCode.toDataURL(card.serial, { errorCorrectionLevel: "H", margin: 2, width: 240 }).then(setQr).catch(() => undefined);
  }, [card]);

  if (error) return <main className="customer-card-page"><section className="customer-card-shell"><a className="visit-wordmark" href="/"><span className="brand-mark"><span /></span><span className="brand-name">luma<span>.</span></span></a><p className="claim-error" role="alert">{error}</p><p className="card-expired-help">Conserva tu tarjeta física y pide al negocio ayuda para recuperar el acceso.</p></section></main>;
  if (!card) return <main className="customer-card-page"><div className="card-loading"><LoaderCircle className="spin" size={25} />Abriendo tu tarjeta…</div></main>;

  const progress = Math.min(100, Math.round((card.stampsCount / card.visitsRequired) * 100));
  return <main className="customer-card-page">
    <section className="customer-card-shell">
      <header className="customer-card-top"><a className="visit-wordmark" href="/"><span className="brand-mark"><span /></span><span className="brand-name">luma<span>.</span></span></a><button type="button" className="install-card-button" onClick={() => setShowInstallHelp((value) => !value)}><Home size={16} /> Guardar en inicio</button></header>
      {showInstallHelp && <aside className="install-help"><strong>{isApple ? "Añádela desde Safari" : "Añádela desde tu navegador"}</strong><p>{isApple ? "Toca Compartir y elige «Añadir a pantalla de inicio»." : "Abre el menú ⋮ del navegador y elige «Añadir a pantalla de inicio» o «Instalar aplicación»."} Guarda esta página en tu móvil para volver a tu tarjeta cuando quieras.</p><button className="install-help-close" onClick={() => setShowInstallHelp(false)}>Entendido</button></aside>}
      <div className="customer-pass" style={{ backgroundColor: card.backgroundColor }}>
        <div className="customer-pass-head"><span className="customer-pass-logo">{card.businessName.slice(0, 1).toLowerCase()}</span><div><strong>{card.businessName.toUpperCase()}</strong><small>TARJETA DE FIDELIDAD</small></div><Sparkles size={19} /></div>
        <div className="customer-pass-title">Cada visita<br />te acerca al premio.</div>
        <div className="customer-pass-count"><span>TUS SELLOS</span><strong>{card.stampsCount} <small>/ {card.visitsRequired}</small></strong></div>
        <div className="customer-stamp-row">{Array.from({ length: card.visitsRequired }, (_, index) => <span className={index < card.stampsCount ? "customer-stamp-collected" : ""} key={index}>{index < card.stampsCount ? <Gift size={15} /> : <i />}</span>)}</div>
        <div className="customer-progress-track"><i style={{ width: `${progress}%` }} /></div>
        <div className="customer-pass-footer"><span>PREMIO AL COMPLETAR</span><strong>{card.discountPercent}% DE DESCUENTO</strong></div>
      </div>
      <div className="customer-card-status">
        <span className="customer-status-pill"><i />{card.rewardsAvailable > 0 ? `${card.rewardsAvailable} premio${card.rewardsAvailable > 1 ? "s" : ""} disponible${card.rewardsAvailable > 1 ? "s" : ""}` : `${card.visitsRequired - card.stampsCount} visita${card.visitsRequired - card.stampsCount === 1 ? "" : "s"} para tu próximo premio`}</span>
        <span className="customer-card-refresh">El progreso se actualiza al volver a abrir esta tarjeta.</span>
      </div>
      <section className="customer-card-qr"><div><span className="subpage-label">TU CÓDIGO DE TARJETA</span><h2>Enséñalo en caja</h2><p>El negocio puede escanear este QR o introducir tu serie para registrar la visita.</p><span className="serial-chip">{card.serial}</span></div>{qr && <img src={qr} alt={`Código de tarjeta ${card.serial}`} />}</section>
      <p className="customer-card-visit-hint"><QrCode size={16} />Para sumar un sello, escanea el QR que te muestre el negocio.</p>
      {card.expiresAt && <p className="customer-card-expiry">Válida hasta {new Intl.DateTimeFormat("es-ES", { dateStyle: "long" }).format(new Date(card.expiresAt))}</p>}
      <footer className="visit-footer">Tu tarjeta se guarda en este móvil · No se necesita una cuenta</footer>
    </section>
  </main>;
}
