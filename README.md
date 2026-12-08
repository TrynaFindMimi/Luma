# Luma Rewards

Panel web para gestionar negocios, cupos, lotes y tarjetas de fidelidad QR/NFC. El MVP registra visitas desde un QR del negocio que rota cada 60 segundos, desbloquea descuentos al 5.º o 10.º sello para una compra futura y evita el doble canje. Cada tarjeta emitida tiene su propio QR de registro. Apple/Google Wallet y NFC SUN reales todavía no están conectados.

## Desarrollo local

1. `cp .env.example .env` (las contraseñas y secretos de ejemplo solo son para local).
2. `docker compose up -d`
3. `npm install`
4. `npm run db:migrate`
5. `npm run db:seed`
6. `npm run db:reset-demo` — limpia solo PostgreSQL local y conserva las cuentas temporales y el negocio sin tarjetas ni cupo.
7. `npm run dev` → abre `http://localhost:3000`

### Cuentas locales

En `/login`, los botones **Administrador** y **Negocio** solo aparecen en `NODE_ENV=development`:

- `admin@luma.test` — `LocalAdminPassphrase-2026!` — código local temporal `000000`; secreto local de Authenticator: `JBSWY3DPEHPK3PXP`.
- `negocio@luma.test` — `LocalMerchantPassphrase-2026!`.

El bypass TOTP `000000` solo existe con `NODE_ENV=development`; en producción el admin necesita TOTP real. La seed crea “Café Nube” con cupo cero para que el admin asigne capacidad antes de emitir. El cliente que recibe una tarjeta no crea cuenta. **No uses estos datos ni el secreto TOTP en producción.** La seed y el reset no deben usarse en producción; el reset además bloquea hosts distintos de localhost.

## Tests

- `npm test` — reglas de cupo, visitas, descuentos, firmas, expiración y TOTP.
- `npm run test:integration` — PostgreSQL real: emisión concurrente, QR de un solo uso y canje idempotente. Requiere `.env`, DB migrada; genera fixtures de integración que se limpian con `db:reset-demo`.
- `npm run build` — build optimizado de Next.js.

## Firebase + Vercel

Los route handlers ya admiten los proveedores `AUTH_PROVIDER=firebase` y `DATA_PROVIDER=firebase`. Para desarrollo local, PostgreSQL sigue como proveedor predeterminado. Firestore Rules bloquea acceso directo desde el cliente; el servidor Vercel usa Firebase Admin y claims `role`/`businessId`. La emisión reserva cupo en una transacción, escribe las tarjetas por lotes y finaliza el lote de forma idempotente; un cron libera reservas abandonadas.

1. Crea Firebase Auth/Identity Platform con Email/Password y MFA TOTP habilitados; crea Firestore y Storage.
2. Usa la Firebase Emulator Suite para pruebas locales (`firebase emulators:start --only auth,firestore,storage`); configura `FIREBASE_AUTH_EMULATOR_HOST`, `FIRESTORE_EMULATOR_HOST` y `NEXT_PUBLIC_FIREBASE_USE_EMULATOR=true`.
3. En `.env`, cambia ambos proveedores a `firebase`, añade las credenciales de Admin y las variables públicas de Firebase; ejecuta `ALLOW_FIREBASE_TEST_SEED=1 npm run firebase:seed` solo contra el emulador/proyecto de desarrollo.
4. En Vercel configura esos secretos server-side, `AUTH_PROVIDER=firebase`, `DATA_PROVIDER=firebase` y `CRON_SECRET`; despliega reglas/índices con `firebase deploy --only firestore:rules,firestore:indexes,storage`.
5. Antes de producción verifica TOTP MFA del admin, App Check, índices, backup/restore, límites/costos de Firestore y el cron en Preview. No uses cuentas temporales en producción.

No hay un proyecto Firebase ni credenciales de despliegue conectadas a esta sesión, así que no he publicado la aplicación. La configuración y las tareas previas están documentadas en [`docs/architecture.md`](docs/architecture.md).
