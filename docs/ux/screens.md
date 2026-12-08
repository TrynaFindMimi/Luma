<!-- Managed with super-ux (ux-contract v4). The design map: every screen and state with coverage. -->
# Luma Rewards — Screens

## Index
| ID | Screen | Used by | Figma | Status | Coverage |
|---|---|---|---|---|---|
| SCR-01 | Dashboard | FLW-01, FLW-02, FLW-03 | — | designed | `components/dashboard.tsx:1` |
| SCR-02 | Businesses | FLW-01, FLW-02 | — | designed | `components/dashboard.tsx:1` |
| SCR-03 | Cards | FLW-03, FLW-06, FLW-07 | — | designed | `components/dashboard.tsx:1` |
| SCR-04 | Issue batch dialog | FLW-03 | — | designed | `components/dashboard.tsx:1` |
| SCR-05 | Claim card | FLW-04 | — | designed | `components/claim-page.tsx:1` |
| SCR-06 | Personalización | FLW-05 | — | designed | `components/dashboard.tsx:1` |
| SCR-07 | Login | FLW-01, FLW-02, FLW-03 | — | designed | `components/login-page.tsx:1` |
| SCR-08 | Mark a visit | FLW-07 | — | designed | `components/customer-visit-page.tsx:1` |
| SCR-09 | Digital web card | FLW-04 | — | designed | `components/customer-card-page.tsx:1` |

## Design system
- **Style pack:** custom — Luma Loyalty (forest, citrus, warm canvas, visit-stamp motif).
- **Calibration:** DESIGN_VARIANCE 5 / MOTION_INTENSITY 3 / VISUAL_DENSITY 5.
- **Figma library:** none; Figma disabled in `foundation.md`.
- **Tokens in code:** `app/luma-tokens.css`.
- **Component source:** `components/`; semantic React and CSS components, no external component kit.
- **Assets:** no bundled merchant images; user uploads are not persisted in the demo.

## Web surfaces
- **Web surfaces:** yes
- Public pages are task surfaces, not marketing pages. Login and claim pages must be `noindex`; QR query values must be removed from analytics/referrers and never include PII.

## Screens

### SCR-01: Dashboard
- **Used by:** FLW-01 (entry), FLW-02 (entry), FLW-03 (entry)
- **Purpose:** make quota and primary next action visible at a glance.
- **Elements:** navigation rail, role/workspace selector in demo, metric cards, quota card, loyalty-rule preview and personalization CTA, recent batches, card preview, add business (admin) / issue cards (business), notice for demo.
- **States:**
  | State | Trigger | Figma frame | Behavior |
  |---|---|---|---|
  | loading | session business list request | — | show existing demo shell; live state hydrates on success |
  | empty | no businesses | — | present create-first-business action |
  | error | API unavailable | — | label data as demo; login/API can be retried |
  | success | loaded data or demo | — | role-specific quota and next action |
- **Coverage:** `components/dashboard.tsx:1`
- **Scenarios:** SCN-001, SCN-002, SCN-003
- **Resources:** quota API, business summary API, businesses API, Luma tokens
- **Status:** designed

### SCR-02: Businesses
- **Used by:** FLW-01, FLW-02
- **Purpose:** find a business and manage its quota.
- **Elements:** search field, status filter (visual placeholder in demo), business rows, available/assigned counts, manage quota, create business.
- **States:**
  | State | Trigger | Figma frame | Behavior |
  |---|---|---|---|
  | loading | list request | — | retain navigation and indicate pending data |
  | empty | no business rows | — | explain there are no businesses and offer create action |
  | error | API failure | — | show retry while preserving search |
  | success | rows returned | — | show remaining quota and active/paused state |
- **Coverage:** `components/dashboard.tsx:1`
- **Scenarios:** SCN-001, SCN-002
- **Resources:** `/api/businesses`, quota adjustment API
- **Status:** designed

### SCR-03: Cards
- **Used by:** FLW-03, FLW-06, FLW-07
- **Purpose:** inspect and start card issuance; show the current business QR; record visits and future discounts.
- **Elements:** available quota, issue-batch action, individual card table (business, serial, status, visits, rewards), batch table, high-ECC per-card QR sheet, rotating business QR (60s) for customer visits, staff fallback visit/canje panel.
- **States:**
  | State | Trigger | Figma frame | Behavior |
  |---|---|---|---|
  | loading | batches request | — | retain context and show progress |
  | empty | no batches/cards | — | explain first issue and loyalty setup; offer issue action |
  | error | batch/visit/redeem request failed | — | show retry; preserve series/amount; do not imply success |
  | success | batches, QR or loyalty result returned | — | show count, QR per card, visits, reward credits and discount amount |
- **Coverage:** `components/dashboard.tsx:1`
- **Scenarios:** SCN-003, SCN-006, SCN-007
- **Resources:** `/api/batches`, `/api/cards`, `/api/visit-challenges`, `/api/visits`, `/api/rewards/redeem`, high-ECC QR generator
- **Status:** designed

### SCR-04: Issue batch dialog
- **Used by:** FLW-03
- **Purpose:** request a bounded batch with quota context.
- **Elements:** available count/progress, quantity input, inline limit error, cancel and confirm (primary).
- **States:**
  | State | Trigger | Figma frame | Behavior |
  |---|---|---|---|
  | success | dialog opens with quota | — | prefill safe quantity and show current availability |
  | error | invalid/over-quota quantity or API conflict | — | preserve input; explain available count and recovery |
- **Coverage:** `components/dashboard.tsx:1`, `app/api/batches/route.ts:1`
- **Scenarios:** SCN-003
- **Resources:** issuance transaction; PostgreSQL quota row lock
- **Status:** designed

### SCR-05: Claim card
- **Used by:** FLW-04
- **Purpose:** register card from signed QR URL or fallback series.
- **Elements:** secure-link state, register action, optional QR visual, manual series field, required international phone field, privacy/duplicate-prevention note, web-card link.
- **States:**
  | State | Trigger | Figma frame | Behavior |
  |---|---|---|---|
  | loading | submit in progress | — | disable primary action and retain input |
  | error | invalid, expired or network failure | — | plain-language recovery; no personal data |
  | success | first valid claim | — | confirm registration and provide an opaque web-card link |
  | already registered | token/series consumed | — | generic message, no cardholder detail |
- **Web surface:**
  - **Route:** `/claim`
  - **Answers:** how to register a received reward card
  - **Indexable:** no — customer-specific claim token may be in the query
  - **Without JS:** registration form/QR verification needs JS; render privacy and fallback guidance
  - **Entity:** none — private transaction page
- **Coverage:** `components/claim-page.tsx:1`, `app/api/claim/route.ts:1`
- **Scenarios:** SCN-004
- **Resources:** token signature verifier, HMAC phone dedupe, one-use DB transaction, QR generator
- **Status:** designed

### SCR-06: Personalización
- **Used by:** FLW-05
- **Purpose:** configure how many visits unlock the discount and its percentage, then personalize the card.
- **Elements:** reward rule (first tab), 5/10 stamp selector, 1–100 percentage field, identity/content/fields/QR tabs, logo upload affordance (not connected), iPhone/Android preview, save version.
- **States:**
  | State | Trigger | Figma frame | Behavior |
  |---|---|---|---|
  | success | editor opened | — | show current preview |
  | warning | unsupported real asset/text in future validator | — | field-local warning before publish |
- **Coverage:** `components/dashboard.tsx:1`
- **Scenarios:** SCN-005
- **Resources:** Luma tokens, `/api/reward-program`, versioned rule; design compatibility validator planned
- **Status:** designed

### SCR-07: Login
- **Used by:** FLW-01, FLW-02, FLW-03
- **Purpose:** establish admin or business session securely.
- **Elements:** email, password, conditional TOTP, submit, recovery message.
- **States:**
  | State | Trigger | Figma frame | Behavior |
  |---|---|---|---|
  | success | initial | — | show email/password and explain admin 2FA |
  | loading | submit | — | disable submit; show progress |
  | error | invalid credentials / TOTP / rate limit | — | preserve email; show next step |
- **Web surface:**
  - **Route:** `/login`
  - **Answers:** how an operator enters the workspace
  - **Indexable:** no — private account surface
  - **Without JS:** login form requires JS
  - **Entity:** none — private account page
- **Coverage:** `components/login-page.tsx:1`, `app/api/auth/login/route.ts:1`
- **Scenarios:** SCN-001, SCN-002, SCN-003
- **Resources:** scrypt password verification, signed session cookie, TOTP
- **Status:** designed

### SCR-08: Mark a visit
- **Used by:** FLW-07
- **Purpose:** let a customer mark one stamp from the business QR without creating an account.
- **Elements:** expiry/QR status, card-series input, primary “Marcar mi visita”, progress and unlocked reward confirmation.
- **States:**
  | State | Trigger | Figma frame | Behavior |
  |---|---|---|---|
  | loading | QR validation / visit submit | — | disable primary action and retain series |
  | empty | valid QR, no series entered | — | explain where to find series on the card |
  | error | expired QR, wrong series, cooldown or network error | — | no stamp; explain recovery and preserve the series |
  | success | first allowed mark | — | show stamp count or unlocked discount |
  | already marked | repeated use of same QR/card | — | confirm it was counted; do not increment twice |
- **Web surface:**
  - **Route:** `/visit`
  - **Answers:** how to add a stamp at a participating business
  - **Indexable:** no — signed, short-lived QR token in query
  - **Without JS:** the challenge is validated by an API; provide a message to ask staff for a fresh QR
  - **Entity:** none — private, short-lived action
- **Coverage:** `components/customer-visit-page.tsx:1`, `app/api/visit-claim/route.ts:1`
- **Scenarios:** SCN-007
- **Resources:** signed 60-second challenge; card serial; visit cooldown / replay store
- **Status:** designed

### SCR-09: Digital web card
- **Used by:** FLW-04
- **Purpose:** give the customer a wallet-free mobile card with current stamp/reward progress and a home-screen shortcut.
- **Elements:** business-branded stamp card, progress and reward, QR for staff/card lookup, series, “Guardar en inicio” instructions, expiry if configured.
- **States:**
  | State | Trigger | Figma frame | Behavior |
  |---|---|---|---|
  | loading | opaque access token lookup | — | show calm loading state |
  | error | expired/revoked/invalid token | — | no card details; advise keeping physical card/contacting business |
  | success | active card found | — | show latest stamps/rewards and QR |
- **Web surface:**
  - **Route:** `/card?access=<opaque-token>`
  - **Answers:** how to see/save the customer's current loyalty card
  - **Indexable:** no — bearer token query; no phone or PII in URL
  - **Without JS:** data loads from private API; show a short instruction to reopen link
  - **Entity:** none — private customer card
- **Coverage:** `components/customer-card-page.tsx:1`, `app/api/customer-card/route.ts:1`
- **Scenarios:** SCN-004
- **Resources:** opaque token hash, QR generator, PWA manifest
- **Status:** designed
