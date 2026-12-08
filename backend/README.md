# Luma Rewards — Backend

Este directorio agrupa la capa de backend del proyecto (API de Next.js, lógica de dominio, migraciones y configuración Firebase).

- `api/`: copia de referencia de los route handlers (`frontend/app/api` es la fuente que Next.js ejecuta en despliegue).
- `lib/`: lógica de dominio, acceso a datos, seguridad y adaptadores (Postgres/Firebase).
- `db/migrations/`: migraciones SQL para el modo Postgres local.
- `firebase/`: reglas e índices de Firestore/Storage.
- `scripts/`: utilidades de migración/seed.

## Modos de datos
- **Local (por defecto):** `AUTH_PROVIDER=postgres` + `DATA_PROVIDER=postgres` con `docker-compose.yml`.
- **Firebase:** `AUTH_PROVIDER=firebase` + `DATA_PROVIDER=firebase` usando Firebase Admin desde los handlers.

## Desarrollo local (Postgres)
```bash
docker compose -f backend/docker-compose.yml up -d
cp backend/.env.example frontend/.env.local
cd frontend && npm install
npm run db:migrate
npm run dev
```

> Estado: **beta** en desarrollo activo. No usar credenciales de ejemplo en producción.
