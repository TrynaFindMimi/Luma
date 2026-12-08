# Luma Rewards (Beta)

Plataforma de fidelización para negocios locales: emisión de tarjetas con QR, registro de visitas y canje de recompensas.

> **Estado: Beta (en desarrollo activo).** El producto está funcional en su núcleo, pero sigue evolucionando. No usar credenciales de ejemplo en producción.

## Estructura del repositorio

```
.
├── frontend/   # App Next.js (landing, panel, flujo de reclamo, API routes)
├── backend/    # Lógica de dominio, migraciones SQL, Firebase rules/scripts
├── docs/       # Arquitectura y notas
└── test/       # Pruebas del dominio
```

- **Frontend (despliegue Vercel):** `frontend/` — Next.js 15. La landing pública vive en `/`, el panel en `/dashboard`.
- **Backend (lógica/datos):** `backend/` — adaptadores Postgres/Firebase, migraciones, reglas Firestore/Storage y scripts.

## Desarrollo local

```bash
# 1) Base de datos local (Postgres)
docker compose -f backend/docker-compose.yml up -d

# 2) Variables de entorno
cp backend/.env.example frontend/.env.local

# 3) Instalar y migrar
cd frontend
npm install
npm run db:migrate
npm run db:seed

# 4) Levantar
npm run dev
# http://localhost:3000
```

### Cuentas demo (solo desarrollo)
- Admin: `admin@luma.test` / `LocalAdminPassphrase-2026!` (TOTP dev: `000000`)
- Negocio: `negocio@luma.test` / `LocalMerchantPassphrase-2026!`

## Despliegue

- **Vercel (frontend):** importar el repo y configurar **Root Directory = `frontend`**. Framework: Next.js. Añadir variables de entorno desde `backend/.env.example`.
- **Firebase:** configurar proyecto y credenciales (ver `backend/firebase/` y `frontend/.env.example`). El config web público se define con `NEXT_PUBLIC_FIREBASE_*`.

## Versión

`v0.1.0-beta.1` — ver `frontend/lib/version.ts`.
