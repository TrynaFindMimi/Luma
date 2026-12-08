"use client";

import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, Building2, Check, ChevronDown, ChevronLeft, Copy,
  ChevronRight, CircleHelp, Clock3, CreditCard, Download, Ellipsis, Eye, Gift, LayoutDashboard,
  Link2, LoaderCircle, LogOut, MapPin, Menu, MoreHorizontal, Plus, QrCode, Search, Settings2, ShieldCheck, Sparkles, TicketCheck,
  Users, WalletCards, X
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import { APP_RELEASE_LABEL, APP_VERSION } from "@/lib/version";

type Business = { id?: string; name: string; assigned: number; issued: number; reserved: number; returned: number; active: boolean };
type Batch = { id: string; name: string; amount: number; date: string; status: string };
type IssuedCard = { id: string; serial: string; claimUrl: string; qrDataUrl?: string };
type ManagedCard = {
  serial: string; status: string; stampsCount: number; visitsRequired: number;
  visitsTotal: number; rewardsAvailable: number; discountPercent: number; createdAt: string; businessName: string;
};
type BusinessLocation = { id: string; name: string; address: string; latitude: number; longitude: number; radiusMeters: number; active: boolean };
type ProximityCampaign = { enabled: boolean; message: string; promotion: string; startTime: string; endTime: string; timezone: string; maxPerDay: number };
type LiveSummary = { issued: number; available: number; activeBusinesses: number; registrations: number; visits: number; redemptions: number };

const initialBusinesses: Business[] = [
  { name: "Café Nube", assigned: 1200, issued: 842, reserved: 34, returned: 12, active: true },
  { name: "Casa Lirio", assigned: 640, issued: 488, reserved: 12, returned: 0, active: true },
  { name: "Hotel Brisa", assigned: 500, issued: 211, reserved: 18, returned: 5, active: true },
  { name: "Mercado Oliva", assigned: 300, issued: 300, reserved: 0, returned: 0, active: false }
];

const initialBatches: Batch[] = [
  { id: "BAT-0284", name: "Café Nube · Tarjeta de fidelidad", amount: 120, date: "Hoy, 10:42", status: "Completado" },
  { id: "BAT-0283", name: "Casa Lirio · Recompensa bienvenida", amount: 80, date: "Ayer, 16:18", status: "Completado" },
  { id: "BAT-0282", name: "Hotel Brisa · Huésped frecuente", amount: 50, date: "Ayer, 11:06", status: "Completado" },
  { id: "BAT-0281", name: "Café Nube · Tarjeta de fidelidad", amount: 100, date: "12 oct, 09:31", status: "Completado" }
];

const navItems = [
  { label: "Resumen", icon: LayoutDashboard },
  { label: "Negocios", icon: Building2 },
  { label: "Tarjetas", icon: WalletCards },
  { label: "Personalización", icon: Sparkles }
];

function getAvailable(b: Business) {
  return b.assigned - b.issued - b.reserved + b.returned;
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("es-ES").format(value);
}

export default function Dashboard() {
  const [businesses, setBusinesses] = useState(initialBusinesses);
  const [businessIndex, setBusinessIndex] = useState(0);
  const [activeNav, setActiveNav] = useState("Resumen");
  const [role, setRole] = useState<"admin" | "business">("admin");
  const [businessMenuOpen, setBusinessMenuOpen] = useState(false);
  const [modal, setModal] = useState<"issue" | "quota" | "create" | null>(null);
  const [toast, setToast] = useState("");
  const [batchCount, setBatchCount] = useState(50);
  const [quotaInput, setQuotaInput] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [issueError, setIssueError] = useState("");
  const [issueRequestKey, setIssueRequestKey] = useState("");
  const [issueBusy, setIssueBusy] = useState(false);
  const issueLock = useRef(false);
  const [batches, setBatches] = useState(initialBatches);
  const [designColor, setDesignColor] = useState("#173c35");
  const [showLedger, setShowLedger] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [liveMode, setLiveMode] = useState(false);
  const [issuedCards, setIssuedCards] = useState<IssuedCard[]>([]);
  const [managedCards, setManagedCards] = useState<ManagedCard[]>([]);
  const [liveSummary, setLiveSummary] = useState<LiveSummary | null>(null);
  const [rewardRule, setRewardRule] = useState({ visitsRequired: 5, discountPercent: 10, version: 1 });
  const currentBusiness = businesses[businessIndex];
  const available = getAvailable(currentBusiness);
  const totalAvailable = businesses.reduce((sum, item) => sum + getAvailable(item), 0);
  const issuedAll = businesses.reduce((sum, item) => sum + item.issued, 0);
  const quotaUsed = currentBusiness.assigned
    ? Math.min(100, Math.round(((currentBusiness.issued + currentBusiness.reserved - currentBusiness.returned) / currentBusiness.assigned) * 100))
    : 0;

  useEffect(() => {
    if (window.sessionStorage.getItem("luma-authenticated") !== "true") return;
    Promise.all([
      fetch("/api/businesses"),
      fetch("/api/batches"),
      fetch("/api/cards"),
      fetch("/api/dashboard/summary")
    ]).then(async ([businessResponse, batchResponse, cardsResponse, summaryResponse]) => {
      if (!businessResponse.ok) {
        window.sessionStorage.removeItem("luma-authenticated");
        return;
      }
      const data = await businessResponse.json();
      if (!Array.isArray(data.businesses)) return;
      const liveBusinesses = data.businesses.map((item: Record<string, unknown>) => ({
        id: String(item.id),
        name: String(item.name),
        assigned: Number(item.assigned),
        issued: Number(item.issued),
        reserved: Number(item.reserved),
        returned: Number(item.returned),
        active: Boolean(item.active)
      }));
      setBusinesses(liveBusinesses);
      setBusinessIndex(0);
      setRole(data.role === "business" ? "business" : "admin");
      setLiveMode(true);
      if (data.role === "business") {
        fetch("/api/reward-program").then(async (response) => {
          if (response.ok) setRewardRule(await response.json());
        }).catch(() => undefined);
      }
      if (batchResponse.ok) {
        const batchData = await batchResponse.json();
        setBatches(batchData.batches.map((item: Record<string, unknown>) => ({
          id: String(item.id).slice(0, 8).toUpperCase(),
          name: String(item.name),
          amount: Number(item.amount),
          date: new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(String(item.createdAt))),
          status: "Completado"
        })));
      } else {
        setBatches([]);
      }
      if (cardsResponse.ok) {
        const cardData = await cardsResponse.json();
        setManagedCards(cardData.cards);
      } else {
        setManagedCards([]);
      }
      if (summaryResponse.ok) setLiveSummary(await summaryResponse.json());
    }).catch(() => undefined);
  }, []);

  const sectionTitle = useMemo(() => {
    const titles: Record<string, [string, string]> = {
      Resumen: ["Un buen día para recompensar.", "Aquí tienes lo que está pasando con tus tarjetas."],
      Negocios: ["Tus negocios, de un vistazo.", "Gestiona el acceso, el estado y los cupos asignados."],
      Tarjetas: ["Cada tarjeta cuenta.", "Controla emisiones, registros y actividad reciente."],
      Personalización: ["Tu recompensa, a tu manera.", "Elige cuántos sellos hacen falta y qué descuento se desbloquea."]
    };
    return titles[activeNav] ?? titles.Resumen;
  }, [activeNav]);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 3200);
  }

  async function issueCards(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (issueLock.current) return;
    setIssueError("");
    if (batchCount < 1 || batchCount > 500) {
      setIssueError("El lote debe contener entre 1 y 500 tarjetas.");
      return;
    }
    if (batchCount > available) {
      setIssueError(available <= 0
        ? "No quedan tarjetas disponibles. Solicita más cupo al administrador."
        : `Cupo insuficiente: solo tienes ${formatNumber(available)} tarjetas disponibles.`);
      return;
    }
    let responseCards: IssuedCard[] = [];
    let responseBatchId = "";
    if (liveMode) {
      issueLock.current = true;
      setIssueBusy(true);
      const requestKey = issueRequestKey || crypto.randomUUID();
      setIssueRequestKey(requestKey);
      try {
        const response = await fetch("/api/batches", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ quantity: batchCount, idempotencyKey: requestKey })
        });
        const data = await response.json();
        if (!response.ok) {
          setIssueError(data.error ?? "No se pudo emitir el lote.");
          return;
        }
        responseCards = Array.isArray(data.cards) ? data.cards : [];
        responseBatchId = String(data.batchId ?? "");
      } catch {
        setIssueError("No pudimos conectar con el servicio. No se emitieron tarjetas.");
        return;
      } finally {
        issueLock.current = false;
        setIssueBusy(false);
      }
    }
    setBusinesses((previous) => previous.map((business, index) =>
      index === businessIndex ? { ...business, issued: business.issued + batchCount } : business
    ));
    setBatches((previous) => [
      { id: responseBatchId ? responseBatchId.slice(0, 8).toUpperCase() : `BAT-${String(285 + previous.length - initialBatches.length).padStart(4, "0")}`, name: `${currentBusiness.name} · Tarjeta de fidelidad`, amount: batchCount, date: "Ahora", status: "Completado" },
      ...previous
    ]);
    setIssuedCards(responseCards);
    if (liveMode) {
      fetch("/api/cards").then((response) => response.ok ? response.json() : null)
        .then((data) => { if (data?.cards) setManagedCards(data.cards); })
        .catch(() => undefined);
    }
    setIssueRequestKey("");
    setModal(null);
    setActiveNav("Tarjetas");
    showToast(`${formatNumber(batchCount)} tarjetas añadidas al lote.`);
  }

  async function updateQuota(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = Number(quotaInput);
    const committed = currentBusiness.issued + currentBusiness.reserved - currentBusiness.returned;
    if (!Number.isInteger(target) || target < committed) {
      setIssueError(`El cupo no puede quedar por debajo de ${formatNumber(committed)} tarjetas ya emitidas o reservadas.`);
      return;
    }
    if (liveMode) {
      try {
        if (!currentBusiness.id) throw new Error("No se encontró el identificador del negocio.");
        const response = await fetch(`/api/businesses/${encodeURIComponent(currentBusiness.id)}/quota`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ assigned: target, note: "Ajuste desde panel de administración" })
        });
        const data = await response.json();
        if (!response.ok) {
          setIssueError(data.error ?? "No se pudo actualizar el cupo.");
          return;
        }
      } catch {
        setIssueError("No pudimos conectar con el servicio. El cupo no ha cambiado.");
        return;
      }
    }
    const delta = target - currentBusiness.assigned;
    setBusinesses((previous) => previous.map((business, index) =>
      index === businessIndex ? { ...business, assigned: target } : business
    ));
    setModal(null);
    setIssueError("");
    showToast(delta === 0 ? "El cupo no ha cambiado." : `Cupo ${delta > 0 ? "aumentado" : "reducido"} en ${formatNumber(Math.abs(delta))}.`);
  }

  async function createBusiness(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!businessName.trim()) return;
    if (liveMode) {
      try {
        const slug = businessName.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        const response = await fetch("/api/businesses", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: businessName.trim(), slug: `${slug}-${Math.random().toString(36).slice(2, 6)}`, quota: 100 })
        });
        const data = await response.json();
        if (!response.ok) {
          setIssueError(data.error ?? "No se pudo crear el negocio.");
          return;
        }
        const refresh = await fetch("/api/businesses").then((result) => result.json());
        const liveBusinesses = refresh.businesses.map((item: Record<string, unknown>) => ({
          id: String(item.id),
          name: String(item.name), assigned: Number(item.assigned), issued: Number(item.issued),
          reserved: Number(item.reserved), returned: Number(item.returned), active: Boolean(item.active)
        }));
        setBusinesses(liveBusinesses);
        setBusinessIndex(Math.max(0, liveBusinesses.findIndex((item: Business) => item.name === businessName.trim())));
        setBusinessName("");
        setModal(null);
        showToast("Negocio creado con un cupo inicial de 100 tarjetas.");
        return;
      } catch {
        setIssueError("No pudimos conectar con el servicio. El negocio no se creó.");
        return;
      }
    }
    setBusinesses((previous) => [...previous, { name: businessName.trim(), assigned: 100, issued: 0, reserved: 0, returned: 0, active: true }]);
    setBusinessIndex(businesses.length);
    setBusinessName("");
    setModal(null);
    showToast("Negocio creado con un cupo inicial de 100 tarjetas.");
  }

  function openQuota() {
    setQuotaInput(String(currentBusiness.assigned));
    setIssueError("");
    setModal("quota");
  }

  async function switchAccount() {
    if (liveMode) await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    if (window.sessionStorage.getItem("luma-auth-provider") === "firebase") {
      try {
        const [{ getApp }, { getAuth, signOut }] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
        await signOut(getAuth(getApp("luma-client")));
      } catch {
        // Server session is already cleared; the next Firebase sign-in can replace client state.
      }
    }
    window.sessionStorage.removeItem("luma-authenticated");
    window.sessionStorage.removeItem("luma-auth-provider");
    window.location.assign("/login");
  }

  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><span /></div>
          <span className="brand-name">luma<span>.</span></span>
          <span className="beta-pill small" style={{marginLeft: 6}} title={`v${APP_VERSION}`}>{APP_RELEASE_LABEL}</span>
          <button className="mobile-close icon-button" aria-label="Cerrar navegación" onClick={() => setMobileNav(false)}><X size={18} /></button>
        </div>
        <div className="workspace-label">ESPACIO DE TRABAJO</div>
        <button className="workspace-select" onClick={() => setBusinessMenuOpen(!businessMenuOpen)} aria-expanded={businessMenuOpen}>
          <span className="workspace-avatar">{role === "admin" ? "L" : currentBusiness.name.slice(0, 1)}</span>
          <span className="workspace-copy"><strong>{role === "admin" ? "Luma Platform" : currentBusiness.name}</strong><small>{role === "admin" ? "Administración" : "Espacio de negocio"}</small></span>
          <ChevronDown size={15} />
        </button>
        {businessMenuOpen && <div className="workspace-popover">
          {liveMode ? <button className="switch-account-option" onClick={switchAccount}><LogOut size={15} /> Cambiar cuenta / cerrar sesión</button> : <>
            <button onClick={() => { setRole("admin"); setBusinessMenuOpen(false); }}>Administración <span>{role === "admin" ? "✓" : ""}</span></button>
            {businesses.map((business, index) => <button key={business.name} onClick={() => { setRole("business"); setBusinessIndex(index); setBusinessMenuOpen(false); }}>{business.name}<span>{role === "business" && businessIndex === index ? "✓" : ""}</span></button>)}
            <button className="switch-account-option" onClick={switchAccount}><LogOut size={15} /> Cambiar cuenta</button>
          </>}
        </div>}

        <div className="nav-section-label">PLATAFORMA</div>
        <nav className="main-nav" aria-label="Navegación principal">
          {navItems.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-link ${activeNav === label ? "nav-link-active" : ""}`} onClick={() => { setActiveNav(label); setMobileNav(false); }}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
              {label === "Negocios" && <span className="nav-count">{businesses.length}</span>}
            </button>
          ))}
        </nav>
        <div className="nav-section-label tools-label">GESTIÓN</div>
        <nav className="main-nav" aria-label="Gestión">
          <button className="nav-link" onClick={() => showToast("La configuración estará disponible en la siguiente fase.")}><Settings2 size={18} strokeWidth={1.8} /><span>Configuración</span></button>
          <button className="nav-link" onClick={() => showToast("Centro de ayuda preparado para conectar.")}><CircleHelp size={18} strokeWidth={1.8} /><span>Ayuda y soporte</span></button>
        </nav>
        <div className="sidebar-bottom">
          <div className="plan-card">
            <div className="plan-icon"><Sparkles size={16} /></div>
            <strong>Tu espacio, a pleno</strong>
            <p>La emisión está lista para crecer contigo.</p>
            <button onClick={() => showToast("Todas las funciones del prototipo están habilitadas.")}>Ver capacidades <ChevronRight size={14} /></button>
          </div>
          <button className="profile-button" onClick={switchAccount} aria-label="Cambiar cuenta o cerrar sesión" title="Cambiar cuenta o cerrar sesión">
            <span className="profile-avatar">SM</span>
            <span className="profile-copy"><strong>Sofía Martínez</strong><small>{role === "admin" ? "Administradora" : "Equipo del negocio"}</small></span>
            <MoreHorizontal size={18} />
          </button>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><button className="mobile-menu icon-button" aria-label="Abrir navegación" onClick={() => setMobileNav(true)}><Menu size={19} /></button><span>Workspace</span><ChevronRight size={14} /><strong>{activeNav}</strong></div>
          <div className="topbar-actions">
          {liveMode ? <span className="demo-pill"><span /> SESIÓN CONECTADA</span> : <a className="demo-pill login-pill" href="/login"><span /> INICIAR SESIÓN</a>}
            <button className="icon-button notification-button" aria-label="Notificaciones" onClick={() => showToast("Todo está al día. No tienes notificaciones nuevas.")}><Bell size={18} /><i /></button>
            {liveMode ? <button className="help-button" onClick={switchAccount}>Cambiar cuenta</button> : <button className="help-button" onClick={() => showToast("El centro de ayuda estará disponible próximamente.")}>Ayuda</button>}
            <button className="top-avatar" aria-label={liveMode ? "Cambiar cuenta" : "Cuenta de demostración"} title={liveMode ? "Cambiar cuenta" : "Cuenta de demostración"} onClick={switchAccount}>SM</button>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-dot" /> {new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date()).toUpperCase()}</div>
              <h1>{sectionTitle[0]}</h1>
              <p>{sectionTitle[1]}</p>
            </div>
            <div className="heading-actions">
              <button className="primary-button" onClick={() => { setIssueError(""); setBatchCount(Math.min(50, Math.max(1, available))); setModal(role === "admin" ? "create" : "issue"); }}><Plus size={17} />{role === "admin" ? "Añadir negocio" : "Emitir tarjetas"}</button>
            </div>
          </div>
          {!liveMode && <div className="demo-notice"><ShieldCheck size={16} /><span><strong>Modo demostración.</strong> Los cambios se mantienen solo en esta sesión. <a href="/login">Inicia sesión</a> para gestionar los datos persistidos.</span><button aria-label="Cerrar aviso" onClick={(event) => event.currentTarget.parentElement?.remove()}><X size={15} /></button></div>}

          {activeNav === "Resumen" && <Overview
            role={role} liveMode={liveMode} liveSummary={liveSummary} rewardRule={rewardRule} currentBusiness={currentBusiness} businesses={businesses} businessIndex={businessIndex}
            setBusinessIndex={setBusinessIndex} available={available} totalAvailable={totalAvailable}
            issuedAll={issuedAll} quotaUsed={quotaUsed} batches={batches} showLedger={showLedger}
            onShowLedger={() => setShowLedger((value) => !value)} onAdjustQuota={openQuota}
            onIssue={() => { setIssueError(""); setBatchCount(Math.min(50, Math.max(1, available))); setModal("issue"); }}
            onViewAll={() => setActiveNav("Tarjetas")} onDesign={() => setActiveNav("Personalización")} onCreateBusiness={() => setModal("create")}
          />}
          {activeNav === "Negocios" && <Businesses businesses={businesses} setBusinessIndex={setBusinessIndex} setRole={setRole} setActiveNav={setActiveNav} onCreate={() => setModal("create")} onAdjust={(index) => { setBusinessIndex(index); setQuotaInput(String(businesses[index].assigned)); setIssueError(""); setModal("quota"); }} />}
          {activeNav === "Tarjetas" && <CardsPage batches={batches} cards={managedCards} available={available} issuedCards={issuedCards} role={role} liveMode={liveMode} onIssue={() => { setIssueError(""); setBatchCount(Math.min(50, Math.max(1, available))); setModal("issue"); }} />}
          {activeNav === "Personalización" && <DesignPage key="loyalty-personalization" initialTab="Recompensa" business={currentBusiness} color={designColor} setColor={setDesignColor} showToast={showToast} liveMode={liveMode} role={role} onRuleSaved={setRewardRule} />}
        </div>
      </section>

      {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setModal(null); setIssueError(""); } }}>
        <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <button className="modal-close icon-button" aria-label="Cerrar" onClick={() => { setModal(null); setIssueError(""); }}><X size={18} /></button>
          {modal === "issue" && <>
            <div className="modal-kicker"><CreditCard size={16} /> EMISIÓN DE TARJETAS DE FIDELIDAD</div>
            <h2 id="modal-title">Prepara tu próximo lote.</h2>
            <p className="modal-intro">Cada tarjeta tendrá <strong>su propio QR y serie únicos</strong>. El cupo se descuenta solo al confirmar.</p>
            <div className="quota-mini"><span>Disponibles ahora</span><strong>{formatNumber(available)} <small>tarjetas</small></strong><div className="quota-mini-track"><span style={{ width: `${Math.max(3, 100 - quotaUsed)}%` }} /></div></div>
            <form onSubmit={issueCards}>
              <label className="field-label" htmlFor="batch-count">Cantidad de tarjetas</label>
              <div className="quantity-stepper"><button type="button" aria-label="Restar una tarjeta" disabled={batchCount <= 1} onClick={() => setBatchCount((value) => Math.max(1, value - 1))}>−</button><input id="batch-count" className="text-input quantity-input" type="number" min="1" max={Math.min(500, available)} value={batchCount} onChange={(event) => setBatchCount(Number(event.target.value))} autoFocus /><button type="button" aria-label="Sumar una tarjeta" disabled={batchCount >= Math.min(500, available)} onClick={() => setBatchCount((value) => Math.min(500, available, value + 1))}>+</button></div>
              <div className="quantity-presets">{[1, 5, 10, 20].filter((value) => value <= Math.min(500, available)).map((value) => <button type="button" className={batchCount === value ? "quantity-preset selected" : "quantity-preset"} key={value} onClick={() => setBatchCount(value)}>{value}</button>)}</div>
              <div className="quantity-guarantee"><QrCode size={17} /><span><strong>{formatNumber(batchCount)} QR únicos</strong><small>Uno por tarjeta · listos para imprimir al terminar</small></span><span className="guarantee-spark">✦</span></div>
              <div className="field-hint">Puedes emitir de 1 a 500 tarjetas por lote, según tu cupo disponible.</div>
              {issueError && <p className="form-error" role="alert">{issueError}</p>}
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Cancelar</button><button type="submit" className="primary-button" disabled={available === 0 || issueBusy}>{issueBusy ? <LoaderCircle className="spin" size={16} /> : <QrCode size={16} />}{issueBusy ? " Creando QR únicos…" : `Emitir ${formatNumber(batchCount)} tarjetas`}</button></div>
            </form>
          </>}
          {modal === "quota" && <>
            <div className="modal-kicker"><Building2 size={16} /> AJUSTAR CUPO</div>
            <h2 id="modal-title">Cupo de {currentBusiness.name}</h2>
            <p className="modal-intro">El ajuste queda registrado en el libro mayor. Las tarjetas ya emitidas no se invalidan.</p>
            <div className="quota-mini"><span>Emitidas · reservadas · devueltas</span><strong>{formatNumber(currentBusiness.issued)} <small>· {formatNumber(currentBusiness.reserved)} · {formatNumber(currentBusiness.returned)}</small></strong></div>
            <form onSubmit={updateQuota}>
              <label className="field-label" htmlFor="quota-count">Nuevo cupo total</label>
              <input id="quota-count" className="text-input" type="number" min="0" value={quotaInput} onChange={(event) => setQuotaInput(event.target.value)} autoFocus />
              {issueError && <p className="form-error" role="alert">{issueError}</p>}
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Cancelar</button><button type="submit" className="primary-button">Guardar cupo</button></div>
            </form>
          </>}
          {modal === "create" && <>
            <div className="modal-kicker"><Building2 size={16} /> NUEVO NEGOCIO</div>
            <h2 id="modal-title">Añadir un negocio</h2>
            <p className="modal-intro">El nuevo espacio empezará con un cupo inicial de 100 tarjetas.</p>
            <form onSubmit={createBusiness}>
              <label className="field-label" htmlFor="business-name">Nombre del negocio</label>
              <input id="business-name" className="text-input" placeholder="Ej. Taller Aurora" value={businessName} onChange={(event) => setBusinessName(event.target.value)} required autoFocus />
              <div className="field-hint">Podrás ajustar el cupo desde el panel del negocio.</div>
              <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModal(null)}>Cancelar</button><button type="submit" className="primary-button"><Plus size={16} /> Crear negocio</button></div>
            </form>
          </>}
        </div>
      </div>}
      {toast && <div className="toast-message" role="status"><span className="toast-check"><Check size={14} /></span>{toast}</div>}
    </main>
  );
}

function Overview(props: {
  role: "admin" | "business"; liveMode: boolean; liveSummary: LiveSummary | null;
  rewardRule: { visitsRequired: number; discountPercent: number; version: number };
  currentBusiness: Business; businesses: Business[]; businessIndex: number;
  setBusinessIndex: (index: number) => void; available: number; totalAvailable: number; issuedAll: number;
  quotaUsed: number; batches: Batch[]; showLedger: boolean; onShowLedger: () => void;
  onAdjustQuota: () => void; onIssue: () => void; onViewAll: () => void; onDesign: () => void; onCreateBusiness: () => void;
}) {
  const { role, liveMode, liveSummary, rewardRule, currentBusiness, businesses, businessIndex, setBusinessIndex, available, totalAvailable, issuedAll, quotaUsed, batches } = props;
  const metrics = role === "admin"
    ? [{ label: "Tarjetas emitidas", value: formatNumber(liveMode ? liveSummary?.issued ?? issuedAll : issuedAll), change: liveMode ? "acumulado" : "+12,8%", icon: WalletCards, tone: "mint" }, { label: "Disponibles", value: formatNumber(liveMode ? liveSummary?.available ?? totalAvailable : totalAvailable), change: "en todos los negocios", icon: Gift, tone: "lavender" }, { label: "Negocios activos", value: String(liveMode ? liveSummary?.activeBusinesses ?? businesses.filter((business) => business.active).length : businesses.filter((business) => business.active).length).padStart(2, "0"), change: `de ${businesses.length} negocios`, icon: Building2, tone: "peach" }, { label: "Tarjetas activadas", value: formatNumber(liveSummary?.registrations ?? 0), change: "total", icon: Users, tone: "blue" }]
    : [{ label: "Tarjetas emitidas", value: formatNumber(currentBusiness.issued), change: liveMode ? "acumulado" : "+12,8% este mes", icon: WalletCards, tone: "mint" }, { label: "Cupo disponible", value: formatNumber(available), change: `de ${formatNumber(currentBusiness.assigned)}`, icon: Gift, tone: "lavender" }, { label: "Visitas registradas", value: formatNumber(liveSummary?.visits ?? 0), change: "total", icon: TicketCheck, tone: "peach" }, { label: "Premios canjeados", value: formatNumber(liveSummary?.redemptions ?? 0), change: "total", icon: Users, tone: "blue" }];
  return <>
    <div className="metric-grid">
      {metrics.map(({ label, value, change, icon: Icon, tone }) => <article className="metric-card" key={label}>
        <div className="metric-card-top"><span className={`metric-icon ${tone}`}><Icon size={18} /></span><button className="more-button" aria-label={`Más opciones: ${label}`}><Ellipsis size={19} /></button></div>
        <div className="metric-value">{value}</div>
        <div className="metric-label">{label}</div>
        <div className={`metric-change ${change.startsWith("+") ? "" : "muted"}`}>{change.startsWith("+") && <ArrowUpRight size={14} />}{change}</div>
      </article>)}
    </div>

    <div className="overview-grid">
      <section className="quota-card">
        <div className="quota-card-header">
          <div><div className="card-overline"><span className="pulse-dot" />{role === "admin" ? "CUPOS DE EMISIÓN" : "TU CUPO DE EMISIÓN"}</div><h2>{role === "admin" ? "Tarjetas listas para salir." : "Tu próxima recompensa empieza aquí."}</h2><p>{role === "admin" ? "Vista de cupo y emisión por negocio." : `${formatNumber(available)} tarjetas disponibles para emitir.`}</p></div>
          <div className="quota-menu-wrap">
            {role === "admin" && <select aria-label="Elegir negocio" className="business-select" value={businessIndex} onChange={(event) => setBusinessIndex(Number(event.target.value))}>{businesses.map((business, index) => <option value={index} key={business.name}>{business.name}</option>)}</select>}
            <button className="quota-more" aria-label="Acciones de cupo" onClick={props.onShowLedger}><Ellipsis size={20} /></button>
          </div>
        </div>
        <div className="quota-number-row"><strong>{formatNumber(available)}</strong><span>de {formatNumber(currentBusiness.assigned)} tarjetas<br />disponibles</span></div>
        <div className="progress-track"><span style={{ width: `${Math.max(2, 100 - quotaUsed)}%` }} /></div>
        <div className="quota-progress-copy"><span>{quotaUsed}% del cupo utilizado</span><span>{formatNumber(currentBusiness.issued + currentBusiness.reserved - currentBusiness.returned)} emitidas</span></div>
        <div className="quota-detail-row">
          <div><span className="quota-legend-dot assigned" /><span>Asignadas</span><strong>{formatNumber(currentBusiness.assigned)}</strong></div>
          <div><span className="quota-legend-dot issued" /><span>Emitidas</span><strong>{formatNumber(currentBusiness.issued)}</strong></div>
          <div><span className="quota-legend-dot reserved" /><span>Reservadas</span><strong>{formatNumber(currentBusiness.reserved)}</strong></div>
          <div><span className="quota-legend-dot returned" /><span>Devueltas</span><strong>{formatNumber(currentBusiness.returned)}</strong></div>
        </div>
        {props.showLedger && <div className="ledger-inline"><div><Clock3 size={15} /> Último ajuste de cupo <span>hace 2 días</span><strong>+200</strong></div><div><Activity size={15} /> Emisión de lote BAT-0284 <span>hoy, 10:42</span><strong>−120</strong></div></div>}
        <div className="quota-card-actions">
          {role === "business" && <button className="light-action" onClick={props.onIssue} disabled={available === 0}><Plus size={16} /> Emitir tarjetas</button>}
          {role === "admin" && <button className="outline-action" onClick={props.onAdjustQuota}>Ajustar cupo <ChevronRight size={15} /></button>}
          {role === "admin" && <button className="text-action" onClick={props.onCreateBusiness}>Añadir negocio</button>}
        </div>
      </section>

      <section className="activity-card reward-overview-card">
        <div className="section-card-heading">
          <div><span className="subpage-label">TU PROGRAMA</span><h2>Un sello por visita. Un premio que vuelve.</h2><p>La regla se aplica a las tarjetas que emitas con este programa.</p></div>
          <span className="reward-rule-badge"><Gift size={15} />{rewardRule.visitsRequired} sellos</span>
        </div>
        <div className="reward-overview-center">
          <div className="reward-percent">{rewardRule.discountPercent}<span>%</span></div>
          <div><strong>de descuento</strong><small>en la próxima compra</small></div>
        </div>
        <div className="reward-stamp-line" aria-label={`El descuento se desbloquea al completar ${rewardRule.visitsRequired} sellos`}>
          {Array.from({ length: rewardRule.visitsRequired }, (_, index) => <span className={index === rewardRule.visitsRequired - 1 ? "stamp-goal" : ""} key={index}>{index === rewardRule.visitsRequired - 1 ? <Gift size={14} /> : <i />}</span>)}
        </div>
        <div className="reward-overview-footer"><span><Sparkles size={14} /> El cliente guarda el descuento para después.</span><button onClick={props.onDesign}>Personalizar recompensa <ChevronRight size={14} /></button></div>
      </section>
    </div>

    <div className="bottom-grid">
      <section className="batches-card">
        <div className="section-card-heading"><div><h2>Lotes recientes</h2><p>Últimas emisiones de tus negocios</p></div><button className="link-button" onClick={props.onViewAll}>Ver todos <ChevronRight size={15} /></button></div>
        <div className="table-wrap">
          <table><thead><tr><th>LOTE</th><th>FECHA</th><th>TARJETAS</th><th>ESTADO</th><th /></tr></thead>
            <tbody>{batches.length ? batches.slice(0, 4).map((batch) => <tr key={batch.id}><td><div className="batch-title"><span className="batch-icon"><Gift size={15} /></span><span><strong>{batch.name}</strong><small>{batch.id}</small></span></div></td><td className="date-cell">{batch.date}</td><td className="amount-cell">{formatNumber(batch.amount)}</td><td><span className="status-pill"><i />{batch.status}</span></td><td><button className="row-more" aria-label={`Opciones ${batch.id}`}><Ellipsis size={17} /></button></td></tr>) : <tr><td colSpan={5}><div className="table-empty"><Gift size={17} /><span>No hay lotes todavía. El primer lote aparecerá aquí.</span></div></td></tr>}</tbody>
          </table>
        </div>
      </section>
      <section className="design-card">
        <div className="section-card-heading"><div><h2>Vista previa de fidelidad</h2><p>Así podría verse el pase en una wallet</p></div><button className="icon-more" aria-label="Más opciones de diseño"><Ellipsis size={18} /></button></div>
        <div className="pass-preview">
          <div className="pass-topline"><span className="pass-logo">{currentBusiness.name.slice(0, 1).toLowerCase()}</span><span className="pass-business">{currentBusiness.name.toUpperCase()}<small>TARJETA DE VISITAS</small></span><span className="pass-chip"><Sparkles size={15} /></span></div>
          <div className="pass-title">Cada visita<br />cuenta.</div>
          <div className="pass-balance"><small>TUS SELLOS · VISTA PREVIA</small><strong>{liveMode ? "0 de 5" : "3 de 5"}</strong><span className="stamp-progress">{Array.from({ length: 5 }, (_, index) => <i className={!liveMode && index < 3 ? "preview-stamp-active" : ""} key={index} />)}</span></div>
          <div className="pass-footer"><span>Premio al completar: 10% dto.</span><span className="pass-code">•• 4821</span></div>
        </div>
        <div className="design-card-bottom"><span className="design-status"><i />{liveMode ? "Vista previa de plantilla" : "Vista previa · demo"}</span><button onClick={() => props.onDesign()}>Editar diseño <ChevronRight size={14} /></button></div>
      </section>
    </div>
  </>;
}

function Businesses({ businesses, setBusinessIndex, setRole, setActiveNav, onCreate, onAdjust }: {
  businesses: Business[]; setBusinessIndex: (index: number) => void; setRole: (role: "admin" | "business") => void;
  setActiveNav: (nav: string) => void; onCreate: () => void; onAdjust: (index: number) => void;
}) {
  return <section className="businesses-panel">
    <div className="list-toolbar"><div className="search-field"><Search size={16} /><input placeholder="Buscar negocio..." aria-label="Buscar negocio" /></div><button className="secondary-button"><span className="filter-dot" /> Estado: todos <ChevronDown size={14} /></button><button className="primary-button" onClick={onCreate}><Plus size={16} /> Nuevo negocio</button></div>
    <div className="business-list">{businesses.map((business, index) => <article className="business-row" key={business.name}>
      <div className="business-identity"><span className={`business-logo logo-${index % 4}`}>{business.name.slice(0, 1)}</span><div><strong>{business.name}</strong><small>{business.name.toLowerCase().replaceAll(" ", "-")}.luma.cards</small></div></div>
      <div className="business-stat"><span>Cupo disponible</span><strong>{formatNumber(getAvailable(business))} <small>/ {formatNumber(business.assigned)}</small></strong><div className="mini-progress"><i style={{ width: `${Math.max(2, 100 - Math.round((business.issued / Math.max(1, business.assigned)) * 100))}%` }} /></div></div>
      <div className="business-stat"><span>Tarjetas emitidas</span><strong>{formatNumber(business.issued)}</strong></div>
      <span className={`business-state ${business.active ? "state-active" : "state-paused"}`}><i />{business.active ? "Activo" : "Pausado"}</span>
      <button className="business-manage" onClick={() => onAdjust(index)}>Gestionar <ChevronRight size={15} /></button>
      <button className="row-more" aria-label={`Abrir ${business.name}`} onClick={() => { setBusinessIndex(index); setRole("business"); setActiveNav("Resumen"); }}><Ellipsis size={18} /></button>
    </article>)}</div>
    <p className="list-footnote"><ShieldCheck size={15} /> El cupo emitido y reservado nunca se invalida al reducir una asignación.</p>
  </section>;
}

function CardsPage({ batches, cards, available, issuedCards, role, liveMode, onIssue }: { batches: Batch[]; cards: ManagedCard[]; available: number; issuedCards: IssuedCard[]; role: "admin" | "business"; liveMode: boolean; onIssue: () => void }) {
  return <section className="subpage-panel">
    <div className="cards-summary-row"><div><span className="subpage-label">CUPO DISPONIBLE</span><strong>{formatNumber(available)}</strong><small>tarjetas listas para emitir</small></div><button className="primary-button" onClick={onIssue} disabled={available === 0}><Plus size={16} /> Emitir nuevo lote</button></div>
    {issuedCards.length > 0 && <IssuedQrCards cards={issuedCards} />}
    <LoyaltyPanel liveMode={liveMode} role={role} />
    <div className="subpage-table-heading"><div><h2>Tarjetas emitidas</h2><p>{role === "admin" ? "Consulta la serie y el progreso de cada negocio." : "Sellos, visitas y premios disponibles."}</p></div><span className="records-count">{formatNumber(cards.length)} tarjetas</span></div>
    <div className="table-wrap"><table className="managed-cards-table"><thead><tr>{role === "admin" && <th>NEGOCIO</th>}<th>SERIE</th><th>ESTADO</th><th>VISITAS</th><th>PREMIOS</th><th>EMITIDA</th></tr></thead><tbody>{cards.length ? cards.map((card) => <tr key={card.serial}>{role === "admin" && <td>{card.businessName}</td>}<td><span className="serial-chip">{card.serial}</span></td><td><span className={`card-status status-${card.status}`}><i />{card.status === "active" ? "Activa" : card.status === "inactive" ? "Sin registrar" : card.status === "blocked" ? "Bloqueada" : "Canjeada"}</span></td><td>{card.stampsCount} / {card.visitsRequired} sellos <small>· {card.visitsTotal} visitas</small></td><td>{card.rewardsAvailable} × {card.discountPercent}%</td><td>{new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric" }).format(new Date(card.createdAt))}</td></tr>) : <tr><td colSpan={role === "admin" ? 6 : 5}><div className="table-empty"><WalletCards size={17} /><span>Aún no hay tarjetas emitidas en este espacio.</span></div></td></tr>}</tbody></table></div>
    <div className="subpage-table-heading"><div><h2>Lotes de emisión</h2><p>Las tarjetas recién emitidas esperan a que su titular las registre.</p></div><button className="secondary-button"><Download size={15} /> Descargar CSV</button></div>
    <div className="table-wrap"><table><thead><tr><th>LOTE</th><th>FECHA DE EMISIÓN</th><th>TARJETAS</th><th>ESTADO</th><th /></tr></thead><tbody>{batches.length ? batches.map((batch) => <tr key={batch.id}><td><div className="batch-title"><span className="batch-icon"><Gift size={15} /></span><span><strong>{batch.name}</strong><small>{batch.id}</small></span></div></td><td className="date-cell">{batch.date}</td><td className="amount-cell">{batch.amount}</td><td><span className="status-pill"><i />{batch.status}</span></td><td><button className="row-more" aria-label="Acciones de lote"><Ellipsis size={17} /></button></td></tr>) : <tr><td colSpan={5}><div className="table-empty"><Gift size={17} /><span>Aún no has emitido tarjetas. Tu primer lote aparecerá aquí.</span></div></td></tr>}</tbody></table></div>
    <div className="batch-note"><ShieldCheck size={17} /><span><strong>Emisión segura.</strong> Cada tarjeta tiene una serie única y un enlace de registro con vigencia limitada. La emisión es atómica: el lote se crea completo o no se crea.</span></div>
  </section>;
}

function LoyaltyPanel({ liveMode, role }: { liveMode: boolean; role: "admin" | "business" }) {
  const [serial, setSerial] = useState("");
  const [purchase, setPurchase] = useState("");
  const [busy, setBusy] = useState<"visit" | "redeem" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [requestKeys, setRequestKeys] = useState<{ visit: string; redeem: string }>({ visit: "", redeem: "" });
  const unavailable = !liveMode || role !== "business";

  async function submit(action: "visit" | "redeem") {
    setError("");
    setMessage("");
    if (unavailable) {
      setError("Inicia sesión con una cuenta de negocio para usar el registro de visitas.");
      return;
    }
    if (!serial.trim()) {
      setError("Introduce el código de serie de la tarjeta.");
      return;
    }
    const purchaseMinor = Math.round(Number(purchase.replace(",", ".")) * 100);
    if (action === "redeem" && (!Number.isSafeInteger(purchaseMinor) || purchaseMinor < 1)) {
      setError("Introduce un importe de compra válido.");
      return;
    }
    setBusy(action);
    const idempotencyKey = requestKeys[action] || crypto.randomUUID();
    if (!requestKeys[action]) setRequestKeys((previous) => ({ ...previous, [action]: idempotencyKey }));
    try {
      const response = await fetch(action === "visit" ? "/api/visits" : "/api/rewards/redeem", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          serial,
          ...(action === "redeem" ? { purchaseAmountMinor: purchaseMinor } : {}),
          idempotencyKey
        })
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "No se pudo completar la operación.");
      } else if (action === "visit") {
        setMessage(data.rewardsEarned > 0
          ? `Visita ${data.visitsTotal} registrada. ¡Descuento del ${data.discountPercent}% desbloqueado! Recompensas disponibles: ${data.rewardsAvailable}.`
          : `Visita ${data.visitsTotal} registrada. Sellos en el ciclo: ${data.stampsCount}.`);
        setSerial("");
        setRequestKeys((previous) => ({ ...previous, visit: "" }));
      } else {
        setMessage(`Descuento aplicado: ${new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(data.discountMinor / 100)} (${data.discountPercent}%).`);
        setSerial("");
        setPurchase("");
        setRequestKeys((previous) => ({ ...previous, redeem: "" }));
      }
    } catch {
      setError("No pudimos conectar con el servicio. No se registró la operación.");
    } finally {
      setBusy(null);
    }
  }

  return <section className="loyalty-panel">
    <div className="loyalty-panel-heading"><span className="metric-icon mint"><TicketCheck size={18} /></span><div><h2>Fidelización en caja</h2><p>Registra visitas y aplica descuentos ganados para una compra futura.</p></div></div>
    {liveMode && role === "business" && <BusinessVisitQr />}
    {!liveMode && <div className="loyalty-demo-note"><ShieldCheck size={15} />El negocio tendrá un QR dinámico para que sus clientes sumen un sello al visitar.</div>}
    {role === "admin" && liveMode && <div className="loyalty-demo-note"><ShieldCheck size={15} />Inicia sesión como negocio para mostrar el QR de visitas y atender tarjetas.</div>}
    <div className="loyalty-actions-grid">
      <div className="loyalty-action-card">
        <label className="field-label" htmlFor="visit-serial">Registrar visita<input id="visit-serial" className="text-input" placeholder="LM-XXXXXXXXXX" value={serial} onChange={(event) => setSerial(event.target.value.toUpperCase())} /></label>
        <button className="secondary-button" disabled={busy !== null || unavailable} onClick={() => submit("visit")}><Plus size={15} />{busy === "visit" ? "Registrando…" : "Sumar una visita"}</button>
      </div>
      <div className="loyalty-action-card">
        <label className="field-label" htmlFor="redeem-amount">Canjear descuento futuro<div className="purchase-input"><span>€</span><input id="redeem-amount" className="text-input" inputMode="decimal" placeholder="Importe de compra" value={purchase} onChange={(event) => setPurchase(event.target.value)} /></div></label>
        <button className="secondary-button" disabled={busy !== null || unavailable} onClick={() => submit("redeem")}><TicketCheck size={15} />{busy === "redeem" ? "Aplicando…" : "Aplicar recompensa"}</button>
      </div>
    </div>
    {message && <p className="loyalty-result" role="status"><Check size={15} />{message}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}

function BusinessVisitQr() {
  const [visitUrl, setVisitUrl] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let disposed = false;
    let expiresAt = 0;
    let refreshing = false;
    async function refreshQr() {
      if (refreshing) return;
      refreshing = true;
      setBusy(true);
      setError("");
      try {
        const response = await fetch("/api/visit-challenges", { method: "POST" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "No se pudo crear el QR de visita.");
        if (disposed) return;
        expiresAt = new Date(data.expiresAt).getTime();
        setVisitUrl(data.url);
        setSecondsLeft(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
      } catch (issue) {
        if (!disposed) setError(issue instanceof Error ? issue.message : "No se pudo crear el QR de visita.");
      } finally {
        refreshing = false;
        if (!disposed) setBusy(false);
      }
    }
    void refreshQr();
    const timer = window.setInterval(() => {
      if (!expiresAt) return;
      const remaining = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 8) void refreshQr();
    }, 1000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, [refreshKey]);

  useEffect(() => {
    if (!visitUrl) return;
    let cancelled = false;
    QRCode.toDataURL(visitUrl, { errorCorrectionLevel: "H", margin: 2, width: 220 })
      .then((image) => { if (!cancelled) setQrImage(image); })
      .catch(() => { if (!cancelled) setError("No pudimos dibujar el QR. Actualízalo."); });
    return () => { cancelled = true; };
  }, [visitUrl]);

  return <div className="business-visit-qr">
    <div className="business-visit-qr-copy"><span className="subpage-label">QR PARA MARCAR VISITAS</span><strong>Deja que el cliente sume su sello.</strong><p>El cliente escanea, escribe la serie de su tarjeta y la visita se registra sin crear una cuenta.</p><span className="visit-qr-expiry"><i />{busy ? "Preparando QR…" : secondsLeft > 0 ? `Se renueva en ${secondsLeft}s` : "Renovando código"}</span><button className="secondary-button" type="button" onClick={() => setRefreshKey((key) => key + 1)} disabled={busy}><QrCode size={15} /> Renovar QR</button></div>
    <div className="business-visit-qr-image">{qrImage && !error ? <img src={qrImage} alt="QR dinámico para marcar una visita en el negocio" /> : <div className="visit-qr-loading"><LoaderCircle className="spin" size={22} /><span>Generando QR</span></div>}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <p className="business-visit-qr-footnote"><ShieldCheck size={14} />Código válido 60 segundos · una visita por tarjeta cada 12 horas</p>
  </div>;
}

function IssuedQrCards({ cards }: { cards: IssuedCard[] }) {
  const [selectedCard, setSelectedCard] = useState<IssuedCard | null>(null);
  const [previewQr, setPreviewQr] = useState("");
  const [qrLoading, setQrLoading] = useState(false);
  const [qrError, setQrError] = useState("");
  const [copied, setCopied] = useState(false);
  const [printCards, setPrintCards] = useState<IssuedCard[]>([]);
  const [printReady, setPrintReady] = useState(false);

  useEffect(() => {
    let active = true;
    setPreviewQr("");
    setQrError("");
    setCopied(false);
    if (!selectedCard) return;
    setQrLoading(true);
    QRCode.toDataURL(selectedCard.claimUrl, { errorCorrectionLevel: "H", margin: 4, width: 480 })
      .then((image) => { if (active) setPreviewQr(image); })
      .catch(() => { if (active) setQrError("No pudimos generar el QR. Cierra y vuelve a abrir la vista."); })
      .finally(() => { if (active) setQrLoading(false); });
    return () => { active = false; };
  }, [selectedCard]);

  useEffect(() => {
    if (!printReady || !printCards.length) return;
    window.print();
    setPrintReady(false);
  }, [printReady, printCards]);

  useEffect(() => {
    if (!selectedCard) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setSelectedCard(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedCard]);

  async function preparePrintSheet() {
    setQrLoading(true);
    setQrError("");
    try {
      const generated: IssuedCard[] = [];
      for (let offset = 0; offset < cards.length; offset += 40) {
        const chunk = await Promise.all(cards.slice(offset, offset + 40).map(async (card) => ({
          ...card,
          qrDataUrl: await QRCode.toDataURL(card.claimUrl, { errorCorrectionLevel: "H", margin: 2, width: 220 })
        })));
        generated.push(...chunk);
      }
      setPrintCards(generated);
      setPrintReady(true);
    } catch {
      setQrError("No pudimos preparar la hoja. Vuelve a intentarlo.");
    } finally {
      setQrLoading(false);
    }
  }

  async function copyClaimUrl() {
    if (!selectedCard) return;
    try {
      await navigator.clipboard.writeText(selectedCard.claimUrl);
      setCopied(true);
    } catch {
      setQrError("No pudimos copiar el enlace en este navegador.");
    }
  }

  return <section className="qr-print-section">
    <div className="qr-print-header"><div><span className="subpage-label">LOTE RECIÉN EMITIDO</span><h2>{cards.length} tarjetas · {cards.length} QR individuales</h2><p>Toca cualquier tarjeta para ver su QR grande. Cada código registra una sola tarjeta.</p></div><button className="secondary-button print-button" onClick={preparePrintSheet} disabled={qrLoading}><Download size={15} />{qrLoading ? "Preparando…" : "Imprimir hoja"}</button></div>
    {qrError && <p className="form-error" role="alert">{qrError}</p>}
    <div className="qr-card-grid">{cards.map((card, index) => <button type="button" className="qr-card" key={card.id} style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }} onClick={() => setSelectedCard(card)}>
      <span className="qr-card-symbol"><QrCode size={22} /></span>
      <span className="qr-card-info"><small>TARJETA {String(index + 1).padStart(2, "0")} DE {cards.length}</small><strong>{card.serial}</strong><em>Ver QR en grande <Eye size={13} /></em></span>
      <ChevronRight className="qr-card-chevron" size={17} />
    </button>)}</div>
    {printCards.length > 0 && <div className="qr-print-grid">{printCards.map((card, index) => <article className="qr-print-item" key={card.id}><img src={card.qrDataUrl} alt={`Código QR ${index + 1} ${card.serial}`} /><div><span>TARJETA {String(index + 1).padStart(2, "0")}</span><strong>{card.serial}</strong></div></article>)}</div>}
    {selectedCard && <div className="qr-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedCard(null); }}>
      <section className="qr-modal-card" role="dialog" aria-modal="true" aria-labelledby="qr-modal-title">
        <button className="modal-close icon-button" aria-label="Cerrar QR" onClick={() => setSelectedCard(null)}><X size={18} /></button>
        <span className="subpage-label">QR INDIVIDUAL · ALTA CORRECCIÓN</span>
        <h2 id="qr-modal-title">{selectedCard.serial}</h2>
        <p>Este código registra solo esta tarjeta y se puede usar una vez.</p>
        {qrLoading ? <div className="qr-modal-loading"><LoaderCircle className="spin" size={24} />Generando código…</div> : previewQr ? <img className="qr-modal-image" src={previewQr} alt={`QR de registro de ${selectedCard.serial}`} /> : null}
        <div className="qr-modal-actions"><button className="secondary-button" onClick={copyClaimUrl}><Copy size={15} />{copied ? "Enlace copiado" : "Copiar enlace"}</button>{previewQr && <a className="primary-button" href={previewQr} download={`${selectedCard.serial}.png`}><Download size={15} /> Descargar PNG</a>}</div>
      </section>
    </div>}
  </section>;
}

function DesignPage({ business, color, setColor, showToast, liveMode, role, initialTab, onRuleSaved }: {
  business: Business; color: string; setColor: (value: string) => void; showToast: (message: string) => void;
  liveMode: boolean; role: "admin" | "business"; initialTab: string;
  onRuleSaved: (rule: { visitsRequired: number; discountPercent: number; version: number }) => void;
}) {
  const [designTab, setDesignTab] = useState(initialTab);
  const [businessLabel, setBusinessLabel] = useState(business.name);
  const [welcome, setWelcome] = useState("Un detalle para ti.");
  const [device, setDevice] = useState<"iPhone" | "Android">("iPhone");
  const [visitsRequired, setVisitsRequired] = useState(5);
  const [discountPercent, setDiscountPercent] = useState(10);
  const [programVersion, setProgramVersion] = useState<number | null>(null);
  const canEditProgram = !liveMode || role === "business";
  const [locations, setLocations] = useState<BusinessLocation[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [locationName, setLocationName] = useState("");
  const [locationAddress, setLocationAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radiusMeters, setRadiusMeters] = useState(200);
  const [locationActive, setLocationActive] = useState(true);
  const [locationError, setLocationError] = useState("");
  const [campaign, setCampaign] = useState<ProximityCampaign>({
    enabled: false, message: "", promotion: "", startTime: "09:00", endTime: "21:00",
    timezone: "Europe/Madrid", maxPerDay: 1
  });

  useEffect(() => {
    if (!liveMode || role !== "business") return;
    fetch("/api/reward-program").then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      setVisitsRequired(data.visitsRequired);
      setDiscountPercent(data.discountPercent);
      setProgramVersion(data.version);
    }).catch(() => undefined);
  }, [liveMode, role, business.id]);

  useEffect(() => {
    if (!liveMode || role !== "business") return;
    fetch("/api/locations").then(async (response) => {
      if (!response.ok) return;
      const data = await response.json();
      const rows = Array.isArray(data.locations) ? data.locations as BusinessLocation[] : [];
      setLocations(rows);
      setCampaign(data.campaign);
      if (rows.length) selectLocation(rows[0]);
    }).catch(() => undefined);
  }, [liveMode, role, business.id]);

  function selectLocation(location: BusinessLocation) {
    setSelectedLocationId(location.id);
    setLocationName(location.name);
    setLocationAddress(location.address);
    setLatitude(String(location.latitude));
    setLongitude(String(location.longitude));
    setRadiusMeters(location.radiusMeters);
    setLocationActive(location.active);
    setLocationError("");
  }

  function startNewLocation() {
    setSelectedLocationId("");
    setLocationName("");
    setLocationAddress("");
    setLatitude("");
    setLongitude("");
    setRadiusMeters(200);
    setLocationActive(true);
    setLocationError("");
  }

  async function saveLocation() {
    setLocationError("");
    if (!locationName.trim() || !locationAddress.trim()) {
      setLocationError("Añade el nombre y la dirección de la ubicación.");
      return;
    }
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      setLocationError("Introduce coordenadas válidas para la ubicación.");
      return;
    }
    const location = {
      ...(selectedLocationId ? { id: selectedLocationId } : {}),
      name: locationName.trim(), address: locationAddress.trim(),
      latitude: lat, longitude: lng, radiusMeters, active: locationActive
    };
    if (!liveMode) {
      const id = selectedLocationId || `demo-${Date.now()}`;
      const localLocation = { ...location, id };
      setLocations((existing) => selectedLocationId
        ? existing.map((item) => item.id === selectedLocationId ? localLocation : item)
        : [...existing, localLocation]);
      setSelectedLocationId(id);
      showToast("Ubicación guardada en la demostración.");
      return;
    }
    if (role !== "business") {
      setLocationError("Inicia sesión con la cuenta del negocio para gestionar ubicaciones.");
      return;
    }
    try {
      const response = await fetch("/api/locations", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ location, campaign })
      });
      const data = await response.json();
      if (!response.ok) {
        setLocationError(data.error ?? "No se pudo guardar la ubicación.");
        return;
      }
      const saved = await fetch("/api/locations").then((result) => result.json());
      const updatedLocations = saved.locations as BusinessLocation[];
      setLocations(updatedLocations);
      setCampaign(saved.campaign);
      const selected = updatedLocations.find((item) => item.id === data.locationId);
      if (selected) selectLocation(selected);
      showToast("Ubicación y reglas de proximidad guardadas.");
    } catch {
      setLocationError("No pudimos conectar. La ubicación no se guardó.");
    }
  }

  async function saveDesign() {
    if (designTab === "Ubicaciones") {
      await saveLocation();
      return;
    }
    if (designTab !== "Recompensa") {
      showToast("El borrador visual se conserva en esta sesión; la publicación en Wallet se habilitará después.");
      return;
    }
    if (liveMode) {
      if (role !== "business") {
        showToast("Inicia sesión con la cuenta del negocio para editar su recompensa.");
        return;
      }
      try {
        const response = await fetch("/api/reward-program", {
          method: "PUT", headers: { "content-type": "application/json" },
          body: JSON.stringify({ visitsRequired, discountPercent })
        });
        const data = await response.json();
        if (!response.ok) {
          showToast(data.error ?? "No se pudo guardar la regla de recompensa.");
          return;
        }
        setProgramVersion(data.version);
        onRuleSaved({ visitsRequired, discountPercent, version: data.version });
        showToast(`Regla de fidelidad v${data.version} guardada. El aspecto del pase queda como borrador local.`);
      } catch {
        showToast("No pudimos conectar con el servicio. La regla no se guardó.");
      }
      return;
    }
    onRuleSaved({ visitsRequired, discountPercent, version: programVersion ?? 1 });
    showToast("Borrador de demostración guardado solo en esta sesión.");
  }
  return <section className="design-editor">
    <div className="editor-panel">
      <div className="editor-header"><div><span className="subpage-label">PERSONALIZACIÓN</span><h2>{designTab === "Ubicaciones" ? "Tu local también forma parte del premio." : "Tu recompensa, a tu manera."}</h2><p>{designTab === "Ubicaciones" ? "Vincula la ubicación y decide cuándo mostrar promociones." : "Define los sellos, el descuento y la apariencia de tu tarjeta."}</p></div><span className="version-badge"><span /> {programVersion ? `Regla v${programVersion}` : "Borrador local"}</span></div>
      <div className="editor-tabs">{["Recompensa", "Ubicaciones", "Identidad", "Contenido", "Campos", "QR"].map((tab) => <button className={designTab === tab ? "editor-tab active" : "editor-tab"} key={tab} onClick={() => setDesignTab(tab)}>{tab}</button>)}</div>
      {designTab === "Identidad" && <div className="editor-fields">
        <label className="field-label">Nombre del negocio<input className="text-input" value={businessLabel} onChange={(event) => setBusinessLabel(event.target.value)} /></label>
        <label className="field-label">Color de fondo<div className="color-input-wrap"><input type="color" value={color} onChange={(event) => setColor(event.target.value)} /><span>{color.toUpperCase()}</span></div></label>
        <label className="field-label">Color del texto<div className="color-input-wrap"><input type="color" defaultValue="#ffffff" /><span>#FFFFFF</span></div></label>
        <div className="upload-field"><span className="upload-icon"><Download size={17} /></span><div><strong>Logotipo del negocio</strong><small>PNG o SVG · hasta 2 MB · fondo transparente recomendado</small></div><button onClick={() => showToast("La subida de imágenes estará disponible al conectar el almacenamiento seguro.")}>Subir archivo</button></div>
        <div className="validation-note"><ShieldCheck size={17} /><span>Los cambios se validan frente a los límites de Apple Wallet y Google Wallet antes de publicarse.</span></div>
      </div>}
      {designTab === "Contenido" && <div className="editor-fields"><label className="field-label">Mensaje de bienvenida<textarea className="text-input text-area" value={welcome} onChange={(event) => setWelcome(event.target.value)} /></label><label className="field-label">Términos y condiciones<textarea className="text-input text-area" placeholder="Añade las condiciones de uso de esta tarjeta." /></label><div className="validation-note"><ShieldCheck size={17} />Usa textos cortos para evitar cortes en la vista de wallet.</div></div>}
      {designTab === "Campos" && <div className="editor-fields">{["Progreso de visitas", "Descuento desbloqueado", "Fecha de vigencia", "Código de serie", "Teléfono", "Ubicación"].map((field, index) => <label className="toggle-field" key={field}><span><strong>{field}</strong><small>{index < 4 ? "Visible en el pase" : "Campo opcional"}</small></span><input type="checkbox" defaultChecked={index < 4} /><i /></label>)}</div>}
      {designTab === "Recompensa" && <div className="editor-fields">
        <div className="field-label">¿A cuántos sellos quieres dar el descuento?<div className="choice-row"><button type="button" disabled={!canEditProgram} className={visitsRequired === 5 ? "choice-active" : ""} onClick={() => setVisitsRequired(5)}>5 sellos</button><button type="button" disabled={!canEditProgram} className={visitsRequired === 10 ? "choice-active" : ""} onClick={() => setVisitsRequired(10)}>10 sellos</button></div></div>
        <label className="field-label">¿De qué porcentaje será el descuento?<div className="discount-field"><input className="text-input" type="number" min="1" max="100" step="1" value={discountPercent} disabled={!canEditProgram} onChange={(event) => setDiscountPercent(Number(event.target.value))} /><span>%</span></div></label>
        <div className="reward-rule-preview"><Gift size={18} /><span>Al completar <strong>{visitsRequired} visitas</strong>, el cliente obtiene <strong>{discountPercent}% de descuento</strong> para una compra futura. Los sellos sobrantes siguen contando.</span></div>
        {liveMode && role === "admin" && <div className="validation-note"><ShieldCheck size={17} />La regla pertenece al negocio. Inicia sesión con la cuenta de Café Nube para cambiarla.</div>}
        {programVersion !== null && <span className="version-badge"><span /> Regla publicada · v{programVersion}</span>}
      </div>}
      {designTab === "QR" && <div className="editor-fields"><label className="field-label">Texto junto al código QR<input className="text-input" defaultValue="Escanea para registrar" /></label><label className="field-label">Color del QR<div className="color-input-wrap"><input type="color" defaultValue="#142b27" /><span>#142B27 · Contraste adecuado</span></div></label><div className="validation-note"><ShieldCheck size={17} />Corrección de errores alta (H). Recomendamos un tamaño impreso mínimo de 22 mm.</div></div>}
      {designTab === "Ubicaciones" && <div className="editor-fields location-editor">
        {locations.length > 0 && <div className="location-list">{locations.map((location) => <button type="button" className={selectedLocationId === location.id ? "location-choice selected" : "location-choice"} key={location.id} onClick={() => selectLocation(location)}><MapPin size={15} /><span><strong>{location.name}</strong><small>{location.address} · {location.radiusMeters} m</small></span><i>{location.active ? "Activa" : "Pausada"}</i></button>)}</div>}
        <div className="location-form-heading"><strong>{selectedLocationId ? "Editar ubicación" : "Añadir ubicación"}</strong><button className="text-action" type="button" onClick={startNewLocation}>+ Nueva ubicación</button></div>
        <label className="field-label">Nombre del local<input className="text-input" value={locationName} onChange={(event) => setLocationName(event.target.value)} placeholder="Ej. Café Nube · Centro" /></label>
        <label className="field-label">Dirección<input className="text-input" value={locationAddress} onChange={(event) => setLocationAddress(event.target.value)} placeholder="Calle, número, ciudad" /></label>
        <div className="coordinates-grid">
          <label className="field-label">Latitud<input className="text-input" type="number" step="any" min="-90" max="90" value={latitude} onChange={(event) => setLatitude(event.target.value)} placeholder="40.4168" /></label>
          <label className="field-label">Longitud<input className="text-input" type="number" step="any" min="-180" max="180" value={longitude} onChange={(event) => setLongitude(event.target.value)} placeholder="-3.7038" /></label>
        </div>
        <label className="field-label radius-field">Radio de proximidad <span>{radiusMeters} m</span><input type="range" min="50" max="1000" step="50" value={radiusMeters} onChange={(event) => setRadiusMeters(Number(event.target.value))} /></label>
        <div className="geofence-preview"><div className="geofence-grid"><span className="geofence-radius" /><span className="geofence-pin"><MapPin size={16} /></span></div><div><strong>Área de proximidad</strong><small>{locationAddress || "Añade la dirección para identificar tu local"} · radio {radiusMeters} m</small></div></div>
        <label className="toggle-field"><span><strong>Ubicación activa</strong><small>La wallet podrá usar este punto cuando esté conectada.</small></span><input type="checkbox" checked={locationActive} onChange={(event) => setLocationActive(event.target.checked)} /><i /></label>
        <div className="campaign-settings">
          <div className="location-form-heading"><strong>Mensaje de proximidad</strong><label className="campaign-enabled"><input type="checkbox" checked={campaign.enabled} onChange={(event) => setCampaign((previous) => ({ ...previous, enabled: event.target.checked }))} /> Activar</label></div>
          <label className="field-label">Mensaje para tus clientes<input className="text-input" maxLength={180} value={campaign.message} onChange={(event) => setCampaign((previous) => ({ ...previous, message: event.target.value }))} placeholder="¡Qué gusto tenerte cerca!" /></label>
          <label className="field-label">Promoción<input className="text-input" maxLength={180} value={campaign.promotion} onChange={(event) => setCampaign((previous) => ({ ...previous, promotion: event.target.value }))} placeholder="Hoy, un extra en tu visita." /></label>
          <div className="coordinates-grid">
            <label className="field-label">Desde<input className="text-input" type="time" value={campaign.startTime} onChange={(event) => setCampaign((previous) => ({ ...previous, startTime: event.target.value }))} /></label>
            <label className="field-label">Hasta<input className="text-input" type="time" value={campaign.endTime} onChange={(event) => setCampaign((previous) => ({ ...previous, endTime: event.target.value }))} /></label>
          </div>
          <div className="coordinates-grid">
            <label className="field-label">Zona horaria<input className="text-input" value={campaign.timezone} onChange={(event) => setCampaign((previous) => ({ ...previous, timezone: event.target.value }))} /></label>
            <label className="field-label">Máximo por día<input className="text-input" type="number" min="1" max="10" value={campaign.maxPerDay} onChange={(event) => setCampaign((previous) => ({ ...previous, maxPerDay: Number(event.target.value) }))} /></label>
          </div>
        </div>
        <div className="validation-note"><ShieldCheck size={17} /><span>Solo guardamos la ubicación de tu negocio. No rastreamos la ubicación de tus clientes.</span></div>
        {locationError && <p className="form-error" role="alert">{locationError}</p>}
      </div>}
      <div className="editor-footer"><button className="secondary-button" onClick={() => showToast("Vista previa actualizada.")}><Eye size={16} /> Vista previa</button><button className="primary-button" onClick={saveDesign} disabled={liveMode && role !== "business"}>{designTab === "Ubicaciones" ? "Guardar ubicación" : designTab === "Recompensa" ? "Guardar recompensa" : "Guardar personalización"}</button></div>
    </div>
    <div className="preview-panel"><div className="preview-heading"><div><span className="subpage-label">VISTA PREVIA EN VIVO</span><h3>Así se verá tu pase</h3></div><div className="device-switch"><button className={device === "iPhone" ? "device-selected" : ""} onClick={() => setDevice("iPhone")}>iPhone</button><button className={device === "Android" ? "device-selected" : ""} onClick={() => setDevice("Android")}>Android</button></div></div><div className={`phone-frame ${device === "Android" ? "android-frame" : ""}`}><div className="phone-island" /><div className="phone-time">9:41 <span>●●● ▰</span></div><div className="wallet-label">{device === "iPhone" ? "Tarjeta de fidelidad" : "Google Wallet"} <span>•••</span></div><div className="wallet-pass" style={{ backgroundColor: color }}><div className="wallet-pass-top"><span className="wallet-brand-icon">{businessLabel.slice(0, 1)}</span><span>{businessLabel.toUpperCase()}<small>RECOMPENSAS</small></span></div><div className="wallet-pass-message">{welcome}</div><div className="wallet-pass-balance"><small>TUS VISITAS</small><strong>{Math.min(3, visitsRequired - 1)} de {visitsRequired}</strong><span className="wallet-stamps">{Array.from({ length: visitsRequired }, (_, index) => <i className={index < Math.min(3, visitsRequired - 1) ? "stamp-filled" : ""} key={index} />)}</span></div><div className="wallet-pass-meta"><span>PREMIO<br /><strong>{discountPercent}% DE DESCUENTO</strong></span><span>SERIE<br /><strong>•• 4821</strong></span></div></div><div className="wallet-actions"><button disabled title="La integración con wallets se habilitará en una fase posterior"><Plus size={18} /> Añadir a {device === "iPhone" ? "Apple Wallet" : "Google Wallet"}</button></div><div className="preview-caption">Vista aproximada. La publicación y el pase real requieren credenciales de wallet.</div></div></div>
  </section>;
}
