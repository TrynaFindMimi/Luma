import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Clock3,
  Gift,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store
} from "lucide-react";
import { APP_RELEASE_LABEL, APP_VERSION } from "@/lib/version";

export const metadata: Metadata = {
  title: "Luma Rewards — Fidelización simple para negocios locales",
  description:
    "Luma ayuda a negocios a emitir tarjetas de fidelidad con QR, registrar visitas y canjear recompensas sin fricción. Producto en beta activa."
};

const features = [
  {
    icon: QrCode,
    title: "QR listo para imprimir",
    text: "Cada tarjeta tiene un registro único. El cliente escanea, reclama y queda activa en segundos."
  },
  {
    icon: Gift,
    title: "Visitas que se convierten en premios",
    text: "Define sellos y recompensa. Luma calcula el progreso y evita canjes duplicados."
  },
  {
    icon: ShieldCheck,
    title: "Control de cupos y seguridad",
    text: "Emisión atómica por negocio, tokens de un solo uso y trazabilidad para operar con confianza."
  },
  {
    icon: BarChart3,
    title: "Panel para operar en vivo",
    text: "Negocios, cupos, lotes y tarjetas en un mismo lugar. Pensado para el día a día del mostrador."
  }
];

const steps = [
  { n: "01", title: "Crea el negocio", text: "El administrador asigna cupo y configura el programa de recompensas." },
  { n: "02", title: "Emite tarjetas", text: "Genera lotes con QR o serie. Sin integraciones complicadas para empezar." },
  { n: "03", title: "Registra y canjea", text: "El cliente marca visitas y canjea su premio cuando toca. Todo queda registrado." }
];

export default function LandingPage() {
  return (
    <main className="landing">
      <header className="landing-nav">
        <div className="landing-brand">
          <div className="brand-mark" aria-hidden="true"><span /></div>
          <span className="brand-name">luma<span>.</span></span>
          <span className="beta-pill" title={`Versión ${APP_VERSION}`}>{APP_RELEASE_LABEL}</span>
        </div>
        <nav className="landing-nav-links">
          <a href="#producto">Producto</a>
          <a href="#como-funciona">Cómo funciona</a>
          <a href="#confianza">Confianza</a>
        </nav>
        <div className="landing-nav-actions">
          <Link className="btn-secondary landing-btn" href="/login">Iniciar sesión</Link>
          <Link className="btn-primary landing-btn" href="/login">Probar demo <ArrowRight size={15} /></Link>
        </div>
      </header>

      <section className="landing-hero" id="producto">
        <div className="landing-hero-copy">
          <p className="eyebrow"><span className="beta-dot" /> En beta pública · construyéndose en abierto</p>
          <h1>Recompensas que tus clientes <span className="landing-accent">sí</span> regresan a usar.</h1>
          <p className="landing-lead">
            Luma es la forma más simple para que un negocio local emita tarjetas de fidelidad con QR,
            registre visitas y entregue premios sin perder el control. Sin hardware especial, sin fricción.
          </p>
          <div className="landing-cta">
            <Link className="btn-primary landing-btn" href="/login">Entrar al panel <ArrowRight size={15} /></Link>
            <a className="btn-secondary landing-btn" href="#como-funciona">Ver cómo funciona</a>
          </div>
          <div className="landing-trust-row">
            <span><BadgeCheck size={15} /> Sin tarjeta de crédito</span>
            <span><Clock3 size={15} /> Listo en minutos</span>
            <span><Smartphone size={15} /> Funciona en el móvil</span>
          </div>
        </div>

        <div className="landing-hero-visual" aria-label="Vista previa del producto">
          <div className="preview-window">
            <div className="preview-topbar">
              <span className="dot red" /><span className="dot yellow" /><span className="dot green" />
              <span className="preview-topbar-title">Panel Luma</span>
              <span className="beta-pill small">Beta</span>
            </div>
            <div className="preview-body">
              <div className="preview-stat-grid">
                <div className="preview-stat">
                  <p className="preview-stat-label">Tarjetas emitidas</p>
                  <p className="preview-stat-value">1.284</p>
                  <p className="preview-stat-note positive">+12% esta semana</p>
                </div>
                <div className="preview-stat">
                  <p className="preview-stat-label">Visitas registradas</p>
                  <p className="preview-stat-value">3.942</p>
                  <p className="preview-stat-note">Hoy: 86</p>
                </div>
                <div className="preview-stat">
                  <p className="preview-stat-label">Premios canjeados</p>
                  <p className="preview-stat-value">217</p>
                  <p className="preview-stat-note">Sin duplicados</p>
                </div>
              </div>
              <div className="preview-card-mock">
                <div className="preview-card-mock-left">
                  <p className="preview-card-brand"><Store size={14} /> Café Nube</p>
                  <p className="preview-card-title">Tu próxima recompensa está cerca</p>
                  <div className="preview-stamps">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <span key={i} className={i < 7 ? "stamp filled" : "stamp"} />
                    ))}
                  </div>
                  <p className="preview-card-foot">7 de 10 sellos · 1 premio disponible</p>
                </div>
                <div className="preview-card-mock-qr">
                  <QrCode size={54} />
                  <span>Escanear</span>
                </div>
              </div>
            </div>
          </div>
          <div className="preview-float">
            <Sparkles size={14} />
            <span>Recompensa desbloqueada</span>
          </div>
        </div>
      </section>

      <section className="landing-section" id="como-funciona">
        <div className="section-head">
          <p className="eyebrow">Cómo funciona</p>
          <h2>De la emisión al canje, en un flujo claro.</h2>
          <p>Diseñado para que el equipo del negocio lo use sin manual y el cliente lo entienda a la primera.</p>
        </div>
        <div className="steps-grid">
          {steps.map((step) => (
            <article className="step-card" key={step.n}>
              <span className="step-n">{step.n}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-section muted" id="confianza">
        <div className="section-head">
          <p className="eyebrow">Lo que trae la beta</p>
          <h2>Lo esencial, bien hecho.</h2>
          <p>Estamos en desarrollo activo. Preferimos un núcleo sólido antes que prometer funciones a medias.</p>
        </div>
        <div className="feature-grid">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <article className="feature-card" key={f.title}>
                <div className="feature-icon"><Icon size={20} /></div>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="landing-cta-band">
        <div>
          <p className="eyebrow">Empieza hoy</p>
          <h2>Prueba Luma con tu negocio.</h2>
          <p>La beta es gratuita mientras afinamos el producto. Tu feedback define el rumbo.</p>
        </div>
        <Link className="btn-primary landing-btn" href="/login">Ir al panel <ArrowRight size={15} /></Link>
      </section>

      <footer className="landing-footer">
        <div className="landing-brand">
          <div className="brand-mark small" aria-hidden="true"><span /></div>
          <span className="brand-name">luma<span>.</span></span>
        </div>
        <p>© {new Date().getFullYear()} Luma Rewards · <span className="beta-inline">Beta v{APP_VERSION}</span> · En desarrollo activo.</p>
        <div className="landing-footer-links">
          <Link href="/login">Acceso</Link>
          <a href="mailto:hola@luma.local">Contacto</a>
        </div>
      </footer>
    </main>
  );
}
