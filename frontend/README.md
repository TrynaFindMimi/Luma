# Luma Rewards — Frontend

Aplicación web (Next.js) de Luma Rewards: landing pública, acceso, panel de operación y flujo de reclamo de tarjetas.

## Scripts
```bash
npm install
npm run dev
npm run build
npm run start
```

## Variables de entorno
Copia `.env.example` a `.env.local` y ajusta los valores. Para la beta/local usa el modo Postgres por defecto.

## Notas
- La landing (`/`) es pública y comunica el estado **beta**.
- El panel vive en `/dashboard` y requiere sesión.
- Fuente de verdad de la API en despliegue: `app/api/`.
