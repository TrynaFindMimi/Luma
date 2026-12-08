# Luma Rewards — arquitectura y plan

## Alcance y supuestos del MVP

- **Primer flujo:** asignación de cupo → emisión de lote atómica → registro de tarjeta por QR o serie manual. Es el recorrido que prueba el límite de negocio y el mayor riesgo de pérdida de inventario.
- **Volumen de diseño inicial:** hasta 100 negocios, 1–500 tarjetas por lote; PostgreSQL se dimensiona para crecer sin cambiar el modelo.
- **País y moneda iniciales:** España / EUR en los datos bootstrap. `country_code` y `currency` se guardan por negocio; no se presupone que los formatos de fechas, divisas o textos sean globales.
- **Tarjeta MVP:** tarjeta de fidelidad por visitas (sello por visita válida); el negocio elige un umbral de 5 o 10 visitas y un porcentaje (por defecto 10%). Al alcanzar el umbral obtiene un descuento para una compra futura; el excedente de sellos continúa y los créditos se pueden acumular. El descuento se consume una vez por compra.
- **Personalización MVP:** plantilla visual aprobada, nombre, logotipo, colores, mensaje, progreso de visitas, premio/porcentaje, serie y campos visibles. El editor visual es una demo local; la regla de visitas sí se guarda en API, pero no se publica todavía en una wallet.
- **No incluido en el MVP ejecutable:** pases firmados reales de Apple/Google, push de actualización de wallet, protocolo NTAG 424 DNA SUN, subida/escaneo antivirus de imágenes, campañas de proximidad ni conexión a un POS físico. La API de visitas/canje está activa; la integración POS se especifica, no se simula como activa.
- **Seguridad de acceso:** cuentas temporales de desarrollo; admin con TOTP real salvo código `000000` disponible únicamente en `NODE_ENV=development`; hash de contraseña scrypt y cookie firmada. En producción no hay código TOTP de prueba. QR opaco y de un uso, sin datos personales. La serie visible comparte superficie de seguridad con el QR; para programas de alto valor añadir PIN oculto o verificación adicional.
- **Diseño:** el MVP propone Figma desactivado (no se proporcionó archivo) y no contiene páginas de marketing/indexables. Las páginas de login y reclamo no se indexan.

## 1. Arquitectura y componentes

```mermaid
flowchart LR
  Admin[Super admin] --> Web[Next.js web / dashboard]
  Merchant[Negocio] --> Web
  Customer[Cliente: QR / URL NFC / serie] --> Claim[Next.js /claim]
  Web --> API[Route handlers / API]
  Claim --> API
  API --> Auth[RBAC + sesión firmada + TOTP]
  API --> Limit[Rate limit compartido]
  API --> PG[(PostgreSQL MVP local)]
  API --> Sign[Servicio de tokens / claves de firma]
  API --> QR[Generación QR ECC-H]
  API -. fase posterior .-> Object[Bucket privado + escaneo antivirus]
  API -. fase posterior .-> Queue[Redis / cola de trabajos]
  Queue -.-> Apple[Apple Wallet Web Service]
  Queue -.-> Google[Google Wallet API]
  Queue -.-> Push[Campañas / notificaciones]
  NFC[NTAG 424 DNA SUN] --> Verify[Verificador criptográfico de contador]
  Verify --> API
  POS[POS / endpoint de canje] --> API
```

**Límites de confianza:** cliente público solo puede consumir un token de registro o serie; no recibe identificadores personales. Admin y negocio usan sesión de servidor, nunca un `role` enviado por el navegador. El negocio se deriva de `session.businessId`; el admin puede gestionar cualquier negocio. Secretos de Wallet, TOTP y firma viven en un secret manager en despliegue (variables locales solo para desarrollo). Nunca se incluyen en el bundle.

**Despliegue acordado:** Next.js en Vercel; Firebase Auth/Identity Platform para identidad/MFA, Firestore para datos y Firebase Storage para imágenes. El código ya ofrece proveedores seleccionables: PostgreSQL local (`AUTH_PROVIDER=postgres`, `DATA_PROVIDER=postgres`) o Firebase (`AUTH_PROVIDER=firebase`, `DATA_PROVIDER=firebase`). El proveedor local sigue activo por defecto; no se ha conectado ni probado contra un proyecto Firebase real. Antes de producción hay que configurar credenciales, activar TOTP MFA/App Check, probar el adaptador con emuladores y completar la migración de datos. Reglas base en `firebase/` y `firebase.json`.

### Perfil Firestore objetivo

- Colecciones: `businesses`, `quotaAccounts`, `quotaLedger`, `batches`, `cards`, `rewardPrograms/{id}/versions`, `visits`, `redemptions`, `registrationTokens`, `auditEvents`, `idempotencyKeys`.
- Autenticación: Firebase Auth/Identity Platform, TOTP MFA obligatorio para claims `role=admin`; custom claims contienen solo `role` y `businessId`. Vercel verifica Firebase ID token en servidor; el browser no puede escribir a Firestore directo. Firestore Rules quedan cerradas por defecto.
- **Emisión dentro del límite de 500 writes de Firestore:** transacción inicial lee negocio/cupo, verifica disponible e idempotencia, incrementa `reserved` y crea batch `pending` + reserva auditada; el route handler escribe tarjetas y hashes en chunks con BulkWriter; transacción final pasa batch a `issued`, mueve `reserved → issued`, escribe ledger/audit y responde. Ante fallo compensa la reserva. Vercel Cron recupera lotes `pending` abandonados; las tarjetas parciales permanecen ocultas mientras el lote no esté `issued`.
- Controles de concurrencia: transacciones Firestore reintentan por conflicto y vuelven a leer cuota; restricciones de unicidad se modelan con docs deterministas de idempotencia y serie. La compensación del lote es idempotente.
- Wallets y archivos: Firebase Storage privado con rutas por `businessId`, URLs limitadas y scan antes de mover a `published/`; claves de firma se mantienen en Secret Manager, no en Vercel client env.
- Configuración base de reglas/índices: `firebase.json`, `firebase/firestore.rules`, `firebase/storage.rules`, `firebase/firestore.indexes.json`; adaptador Admin en `lib/firebase-store.ts`. Falta validar la transacción Firestore en Emulator Suite y bajo carga.

## 2. Modelo de datos

Implementado en `db/migrations/001_initial.sql`. UUID para recursos públicos, timestamps UTC, importes en unidad menor (`balance_minor`), no almacenar PII de titular en la tarjeta ni en el QR.

| Entidad | Campos / relación importante |
|---|---|
| `app_users` | email único, hash scrypt, `role` admin/business, business opcional solo para admin, secreto TOTP admin, activo |
| `businesses` | nombre, slug, país, divisa, estado activo |
| `quota_accounts` | por negocio: `assigned_count`, `issued_count`, `reserved_count`, `returned_count`; bloqueo de fila en ajustes/emisión |
| `quota_ledger` | append-only: movimiento, cantidad positiva, actor, referencia, nota, fecha |
| `issuance_batches` | negocio, cantidad 1–500, creador, clave idempotente única por negocio |
| `cards` | serie única, estado (`inactive/active/redeemed/blocked`), saldo, expiración, versión de diseño |
| `reward_programs` / `reward_program_versions` | negocio, umbral 5/10, porcentaje, número inmutable; cada tarjeta se fija a una versión |
| `cards` (fidelidad) | `stamps_count`, `visits_total`, `rewards_available`, versión de programa |
| `card_visits` | visita inmutable: tarjeta, negocio, clave idempotente, número de visita, sellos posteriores y premios ganados |
| `visit_challenges` / `visit_challenge_uses` | QR firmado del negocio, vence a los 60 s; varios clientes lo pueden usar, pero una misma tarjeta solo una vez por challenge |
| `registration_tokens` | hash SHA-256, expiración, método y `consumed_at`; el token original nunca se persiste |
| `customer_card_tokens` | hash del acceso privado persistente a la tarjeta web; revocable; token opaco, sin PII, se entrega solo tras un reclamo correcto |
| `design_templates` | especificación JSON y aprobación de admin |
| `design_versions` | negocio, plantilla, número secuencial, spec JSON y resultado de validación |
| `redemptions` | tarjeta, negocio, importe, actor, clave idempotente |
| `audit_events` | actor, negocio, acción, entidad, metadata JSON; update/delete bloqueados por trigger |
| `request_rate_buckets` | hash de IP/identidad, endpoint, ventana y contador compartido |

### Libro de cupos y reglas

- Fórmula: `disponible = asignado − emitido − reservado + devuelto`.
- `devuelto` solo puede crecer al liberar una tarjeta inválida/no reclamada; una tarjeta ya activada o canjeada no se recicla automáticamente.
- **Emisión:** transacción `BEGIN` → `SELECT ... FOR UPDATE` en negocio y cupo → validar estado y disponibilidad → insertar lote, tarjetas, hashes QR, movimiento y auditoría → incrementar emitido → `COMMIT`. Cualquier fallo hace `ROLLBACK`. La fila bloqueada serializa dos emisiones concurrentes del mismo negocio; el `idempotency_key` previene duplicados por reintento.
- **Reducción:** bloquear fila y rechazar un total inferior a `emitido + reservado − devuelto`. Por eso nunca quedan emisiones existentes por encima del cupo.
- El ledger se trata como fuente de auditoría; las cuentas de cupo son proyecciones transaccionales que se pueden reconciliar con él. Los movimientos usan cantidades positivas con `movement` indicando dirección.
- **Visita:** bloquear tarjeta → confirmar negocio activo y tarjeta activada → añadir 1 a `visits_total` y al ciclo de sellos → por cada umbral alcanzado crear créditos de premio y conservar el resto → insertar visita y auditoría → commit.
- **Canje futuro:** bloquear tarjeta → exigir `rewards_available > 0` → calcular `floor(importeCompra × porcentaje / 100)` → consumir exactamente un crédito → insertar canje/auditoría idempotentes → commit. No se aplica el descuento en la visita que alcanza el umbral.

## 3. Endpoints y recorridos

### MVP implementado

| Método y ruta | Rol | Función |
|---|---|---|
| `POST /api/auth/login` | público limitado | contraseña; TOTP obligatorio si `role=admin`; crea cookie HTTP-only |
| `POST /api/auth/logout` | sesión | invalida cookie |
| `GET /api/auth/me` | sesión | consulta identidad y rol |
| `GET /api/businesses` | admin / negocio propio | lista negocio(s), estado y libro resumido |
| `GET /api/cards` | admin / negocio propio | lista series, estado, progreso de visitas y premios sin exponer tokens |
| `POST /api/businesses` | admin | alta y cupo inicial, auditoría |
| `PATCH /api/businesses/:id/quota` | admin | ajuste de asignación, rechazo seguro si reduce por debajo del comprometido |
| `POST /api/batches` | negocio autenticado | emisión idempotente de 1–500 tarjetas |
| `GET/PUT /api/reward-program` | negocio autenticado | consulta/crea versión de regla de visitas y porcentaje |
| `POST /api/visits` | negocio autenticado | registra una visita idempotente y desbloquea premios |
| `POST /api/visit-challenges` | negocio autenticado | emite URL firmada para el QR rotatorio del local |
| `POST /api/visit-claim` | público con rate limit | cliente marca un sello escaneando el QR e introduciendo la serie |
| `POST /api/rewards/redeem` | negocio autenticado | aplica un premio a una compra futura y consume un crédito |
| `POST /api/claim` | público con rate limit | consume token firmado o código de serie |
| `GET /api/customer-card` | cliente con acceso opaco | lee sellos/recompensas actuales; teléfono nunca se devuelve |
| `GET /api/customer-card/manifest` | navegador móvil con acceso opaco | manifest de instalación con inicio en la URL de esa tarjeta |
| `GET /api/health` | público | salud del servicio |

La demo también permite explorar panel, lista de negocios, lotes y personalización con estado local; siempre lo rotula como demostración. Las acciones reales de administración/emisión usan la API con una sesión conectada. La sección de analíticas detalladas está fuera del MVP actual.

### Contrato objetivo por fases

- `PATCH /api/businesses/:id/status`, `GET /api/businesses/:id/quota-ledger`, `GET /api/audit-events` (admin).
- `GET /api/batches`, `GET /api/cards`, `GET /api/dashboard/summary`, `GET /api/redemptions` (negocio propio).
- `POST /api/cards/:id/block`, `POST /api/cards/:id/return`, `POST /api/redemptions` (negocio/POS; idempotencia y límites de saldo).
- `GET /api/design/templates`, `POST /api/design/versions`, `POST /api/design/versions/:id/approve`, `POST /api/design/versions/:id/publish`, `POST /api/design/validate`.
- `GET /api/cards/:id/wallet/apple.pkpass`, `POST /api/wallet/google/save`, `POST /api/wallet/apple/v1/passes/...`, `POST /api/wallet/google/objects/:id/refresh`.
- `GET /r/:sunMessage` (NFC SUN validado), `POST /api/locations`, `POST /api/campaigns`, `POST /api/push/...`.
- Rate limit público recomendado: login 8 / 5 min por IP+email; claim 12 / 5 min por IP; NFC y canje con cuotas independientes; aplicar en Redis compartido o tabla atómica equivalente, nunca en memoria por instancia.

### Flujos de usuario

1. **Admin:** inicia sesión + TOTP → crea negocio → asigna cupo → consulta movimientos → aumenta cupo o reduce solo hasta el total comprometido → pausa/reactiva negocio (fase posterior) → revisa auditoría global.
2. **Negocio:** inicia sesión → define 5/10 visitas y porcentaje → emite un lote → imprime series/QR → registra visitas → al umbral se crea un descuento → en la compra futura aplica un crédito una sola vez. Previsualización, wallets y reportes reales se completan después.
3. **Cliente QR:** abre URL → captura teléfono internacional → servidor valida firma, hash, expiración y que el hash del teléfono no tenga otra tarjeta en ese negocio → consumo atómico del token → tarjeta activa y enlace opaco a la tarjeta web. Segundo intento: respuesta neutra “Esta tarjeta ya fue registrada”, sin datos del titular.
4. **Cliente QR de visita:** negocio muestra un QR firmado que rota cada 60 s → cliente lo escanea, escribe la serie física y obtiene un sello sin cuenta. Un challenge acepta varias tarjetas, pero una tarjeta no puede reutilizarlo; el mismo cliente QR tiene cooldown de 12 h.
5. **Cliente NFC:** toca chip → SUN envía URL + contador + MAC → servicio verifica MAC/contador monotónico anti-replay → redirige al mismo reclamo sin divulgar titular. Si NFC falla, entra a `/claim` y escribe serie.
6. **Fidelidad/canje:** POS o negocio autentica comercio → registra visita por serie → al umbral se actualiza progreso y reward credit → en una compra posterior descuenta un crédito, calcula porcentaje y audita la operación.

## 4. Flujos técnicos de sistemas externos

### QR y NFC

- QR contiene URL HTTPS firmada con `cardId`, expiración y aleatorio de alta entropía; ningún nombre, email o saldo. Persistir SHA-256 del secreto, caducidad y uso; firmar HMAC SHA-256 con clave dedicada, comparación constante, token por defecto válido 72 h. Código QR debe usar ECC `H` y margen; validar contraste mínimo y tamaño impreso en pruebas físicas.
- El endpoint claim bloquea el registro token y tarjeta en una misma transacción; solo el primer intento cambia `consumed_at` y `inactive → active`. Repetición/expiración devuelve texto genérico. El fallback por serie comparte la misma transacción y consume el mismo token.
- **NTAG 424 DNA:** no asumir que “URL firmada” evita clonación por sí sola. Configurar SDM/SUN, secreto por tarjeta diversificado en HSM/KMS, verificar CMAC sobre los campos exactos definidos por NXP, autenticar UID/counter, exigir contador monotónico por UID y rechazar replays/out-of-order; rotación de claves, inventario de chips y tests con mensajes adulterados. El MVP no verifica SUN.

### Tarjeta web del cliente (MVP, sin wallet nativa)

- Tras el primer reclamo correcto, el servidor genera un token aleatorio de acceso, persiste solo su SHA-256 y devuelve `/card?access=<token>`; el URL no contiene teléfono, nombre ni saldo.
- La vista muestra negocio, sellos, premio, vigencia y un QR con la serie para que el comercio pueda localizar la tarjeta. El cliente puede usar “Guardar en inicio”; el manifest usa la misma URL para que el atajo abra su tarjeta concreta.
- Los datos se recargan desde `/api/customer-card` al abrir. Es una tarjeta web instalable; no se afirma que aparezca dentro de Apple Wallet/Google Wallet ni que tenga push nativo.
- El teléfono de reclamo se normaliza a E.164 y se firma con HMAC; solo se guarda el hash y los últimos cuatro dígitos. Un índice único por negocio bloquea una segunda tarjeta. No se guarda el número en claro, URL ni auditoría.

### Regla de visita / descuento

- La tarjeta emitida queda asociada a una versión de programa (el cambio de regla aplica a tarjetas futuras, salvo migración explícita de cohortes).
- Cada visita válida suma un sello; al llegar a 5 o 10 se crea uno o más créditos, el contador conserva el excedente. Esto permite acumular créditos si se cruzan varios ciclos antes del canje.
- El descuento se calcula sobre la compra futura en unidad menor de moneda; `discount_percent` y monto se guardan en redención. La clave idempotente evita doble conteo por reintento.
- Las rutas POS usan sesión de negocio y serie; la regla es server-side. El cliente no necesita cuenta.
- **QR del local:** cada 60 s se emite un challenge HMAC distinto. El mismo QR lo pueden usar varios clientes; `visit_challenge_uses` hace único el uso por tarjeta y challenge. Se aplica un cooldown conservador de 12 h por tarjeta a los QR de cliente; el panel del negocio muestra un contador y refresca el código automáticamente. Los challenges expirados se purgan pasado un día.

### Apple Wallet y Google Wallet

1. Construir pase desde una versión aprobada de diseño y atributos de tarjeta.
2. Apple: representar la tarjeta como `storeCard`/pase de fidelidad y firmar `.pkpass` con certificado Pass Type ID; mantener endpoint web service de registro, seriales y push APNs al actualizar. Google: crear loyalty class/object y firmar JWT de Save-to-Wallet con cuenta de servicio; actualizar progreso/recompensa mediante Wallet API.
3. URLs de firma y certificados en secret manager; rotación documentada, permisos mínimos, alertas por expiración.
4. Al actualizar, modificar el mismo serial/object ID y enviar notificación de actualización. No pedir reinstalación.
5. **Ubicación:** Apple `locations` + `maxDistance`; Google `locations`. Enviar solo ubicaciones de negocio y mensajes permitidos; no rastrear al cliente en backend. El permiso de ubicación y la revocación se controlan en el dispositivo/wallet.

### Proximidad

Almacenar ubicación y radio por negocio, pero enviar promociones solo en ventanas horarias configuradas, con frecuencia máxima por campaña y credencial; validar zona horaria, quiet hours, deduplicación, consentimiento y revocación. Encolar envío y registrar resultado/opt-out. No incluir trayectorias ni historial de localización del cliente.

## 5. Editor y compatibilidad

El esquema versionado del diseño debe incluir plantilla aprobada; colores de fondo/texto/etiquetas; logo/icono; banner estándar y retina; nombre, descripción, bienvenida y términos; visibilidad/etiquetas de campos; texto y color QR; y `locations` aprobadas. Versiones son inmutables: editar crea `version + 1`; publicar crea evento auditable y selecciona qué tarjetas existentes actualizan (todas, futuras, o cohorte). Restaurar crea una nueva versión con el contenido anterior, no reescribe historia.

Antes de guardar/publicar validar:

- **Apple:** pase de fidelidad `storeCard`, campos admitidos por `pass.json`, longitud máxima, colores CSS válidos, estructura JSON, tamaños/formatos de icon, logo, strip/background y retina según tipo de pase y plataforma; recursos requeridos y firma de prueba.
- **Google:** campos de `LoyaltyClass` / `LoyaltyObject`, límites de texto y `localizedString`, imágenes URI HTTPS y dimensiones/peso permitidos, color CSS, class/object coherentes, ubicaciones dentro del máximo soportado por API.
- **Ambas:** formatos PNG/JPEG permitidos, metadatos/EXIF retirados, dimensiones y peso; logo con área segura; contraste WCAG en textos; QR oscuro sobre claro, ECC-H, ratio de contraste y renderizado de prueba; copy truncation en iPhone/Android.
- Subidas: URL firmada corta a bucket privado, validar MIME real y dimensiones, analizar antivirus/sandbox antes de publicar, bloquear SVG activo o sanitizar, mantener asset original separado de derivados.
- Previsualización viva iPhone/Android es aproximada, no reemplaza la validación del proveedor. El editor actual solo previsualiza color, texto y switches; no persiste versión ni sube imágenes.

## 6. Seguridad y operación

- RBAC en servidor y aislamiento multi-tenant; admin con TOTP obligatorio en producción (MFA Firebase o TOTP local); cookie HTTP-only/SameSite, secure en producción, TLS y rotación de claves.
- Tokens QR de un uso/TTL, firma HMAC, hash almacenado, respuesta de repetición sin PII, rate limit en DB (Redis en producción), serie con límite de intentos y alerta de abuso.
- Transacción y bloqueo pesimista en PostgreSQL local; transacción + reserva/compensación en Firestore; idempotency keys y checks server-side. No confiar en controles de UI.
- Auditoría append-only + exportación externa inmutable; alerta por discrepancia entre libro y cuenta.
- Secretos solo en gestor de secretos; claves Wallet y claves NFC específicas/rotables, no en código, logs ni variables frontend.
- Pendiente para producción: Firebase App Check; CSRF token para escrituras de sesión además de SameSite; política CSP; gestión de sesiones revocables; política de retención/privacidad; antivirus de uploads; backup/restore test; probar el cron y carga/concurrencia de Firestore.

## 7. Fases

1. **MVP ejecutable local:** login/RBAC + TOTP admin (bypass solo local), negocios/cupos, emisión concurrente, QR de un uso/serie, configuración de regla, visita y descuento futuro idempotentes, cuentas temporales, auditoría y editor demo. Backend local usa PostgreSQL; wallets/NFC/proximidad no están activos.
2. **Preparar producción Firebase/Vercel:** configurar proyectos separados y secretos; migrar datos; probar Auth/MFA y Firestore con Emulator Suite; activar App Check, observabilidad, CSRF/CSP y backups; desplegar primero a Vercel Preview.
3. **Wallet:** diseño publicado/versionado, certificados/APNs Apple, JWT + Google Wallet API, actualización de sellos/recompensas y notificaciones push.
4. **NFC y POS:** NTAG 424 DNA SDM/SUN con anti-replay, integración con POS real, devoluciones/reversos y soporte de offline definido.
5. **Proximidad:** ubicaciones de pase, campañas con consentimiento/frecuencia/horario y tareas asíncronas. Este MVP no incluye un módulo de analíticas detalladas.
6. **Escala multi-país:** localización, reglas de promociones/consumo según jurisdicción, monedas y carga de concurrencia.

## 8. Pruebas requeridas

| Prueba | Criterio de aceptación |
|---|---|
| Cupo concurrente (Postgres real) | Dos lotes simultáneos de 1 con disponibilidad 1: uno confirma, otro recibe conflicto; `issued` nunca supera `assigned`; una sola pareja de lote/movimiento/auditoría |
| Idempotencia de lote | Misma key + negocio no duplica tarjetas ni consume dos veces el cupo |
| Reducción de cupo | Rechaza target bajo emitido+reservado−devuelto; acepta igualdad; auditoría registra antes/después |
| Dedupe de cliente | Mismo HMAC de teléfono en el mismo negocio no activa una segunda tarjeta; sin teléfono en claro/URL/logs |
| Tarjeta web | token válido muestra progreso; token cambiado/revocado falla; manifest abre la misma tarjeta en inicio móvil |
| Visitas y premio | la visita 5/10 crea un crédito futuro; excedentes pasan al ciclo siguiente; retries no duplican sellos |
| Canje de descuento | descuento porcentual correcto; crédito consumido una vez; saldo insuficiente, importe inválido y doble submit no aplican un segundo descuento |
| QR de un uso | Reclamos concurrentes del mismo token: un `registered`, el otro genérico `already_registered`; tarjeta activa una vez |
| Firma QR de alta | Firma válida pasa; manipulación de cardId/token/firma y expiración fallan; la respuesta no tiene PII |
| QR de visita | Challenge vence a 60 s; dos clientes distintos pueden usarlo; la misma tarjeta no suma dos veces con ese QR ni dentro del cooldown de 12 h |
| Código serie | Formato inválido/serie desconocida entrega error genérico; serie consumida no registra dos veces |
| Rate limiting | Umbral compartido limita por ventana y permite de nuevo después; no depender de memoria local |
| TOTP/RBAC | Admin sin TOTP no inicia sesión; rol negocio no lee/ajusta otro negocio; sesión expirada se rechaza |
| SUN NFC (fase 4) | CMAC equivocado, contador repetido, contador menor y UID alterado son rechazados; mensaje válido redirige al mismo reclamo |
| Geofencing (fase 5) | Ubicación/radio, quiet hours, opt-in, frecuencia, timezone y revocación se cumplen; no se conserva historial de posición |
| Diseño | Límites de textos/assets/campos, contraste QR, esquema Wallet, aprobación y versión antigua/restaurada pasan o muestran error antes de publicar |

## Ejecutar localmente

1. Copiar `.env.example` a `.env`; cambiar secretos y contraseñas bootstrap (mínimo 14 caracteres).
2. `docker compose up -d` → `npm install` → `npm run db:migrate` → `npm run db:seed` → `npm run dev`.
3. Usa las cuentas locales de `README.md`; `000000` como TOTP solo se acepta en `NODE_ENV=development`.
4. `npm test`; `npm run test:integration` contra una base PostgreSQL de pruebas después de migrar.

La seed es solo de desarrollo y no sobrescribe contraseñas existentes. El ejemplo de secret TOTP de `.env.example` es público y no debe usarse fuera de local.
