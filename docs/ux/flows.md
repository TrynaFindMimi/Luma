<!-- Managed with super-ux (ux-contract v4). The HOW layer: task analysis and user flows scenarios trace to. -->
# Luma Rewards — Flows

## Provisional product profile

| Dimension | Value | Source |
|---|---|---|
| Platform | Web; public mobile web claim flow | brief |
| Money model / purchase surface | none in scope | brief; platform charges not requested |
| Distribution | web-direct | brief |
| Acquisition | unknown | assumed |
| Forms | yes: business, quota, login, batch, claim | brief |
| Analytics | reports are requested; event pipeline not yet connected | brief |
| Personalization | rule-based merchant design | brief |
| Engagement mechanics | none | assumed |

No Refero/Mobbin/Lazyweb reference server is available in this session; flows derive from the approved product brief and are not competitor-derived. A custom **Luma Loyalty** style uses warm paper, forest, citrus and stamp motifs; it replaces the previous generic admin look. Dial calibration: **DESIGN_VARIANCE 5 / MOTION_INTENSITY 3 / VISUAL_DENSITY 5** (expressive loyalty surface; motion is limited to brief entrance/feedback and reduced-motion users get a still state).

## FLW-01: Create a merchant and initial quota
- **Traces:** ST-001 (JTBD-01, JRN-01/#2)
- **Goal:** admin creates a merchant with a known allowance
- **Entry points:** admin Dashboard → “Añadir negocio”; Negocios → “Nuevo negocio”
- **Success exit:** merchant is listed with initial assignment and ledger entry
- **Task analysis:**
  1. Open create-merchant form.
  2. Enter name; platform chooses a unique slug.
  3. Confirm; see merchant and initial quota.
- **Rejected shape:** multi-step wizard with separate quota screen; rejected because the initial quota is part of provisioning and should be visible in the same confirmation.
- **Flow:**
```mermaid
flowchart TD
  A[Screen: Dashboard] -->|Add merchant| B[Screen: Create merchant form]
  B -->|invalid details| E[Inline error + edit]
  E --> B
  B -->|valid details| C{Save succeeds?}
  C -->|yes| D[Screen: Businesses list with quota]
  C -->|no| F[Error + retry, fields preserved]
  F --> B
```
- **Screens traversed:**
  | Screen | States used here |
  |---|---|
  | SCR-01 Dashboard | success |
  | SCR-02 Businesses | empty, loading, error, success |
- **Practice compliance:** PRN-05 applied (quota is integer-bounded); PRN-09 applied (duplicate slug explains correction); BP-216..227 adapted (dashboard shows aggregate, then list); destructive-action practices not applicable.

## FLW-02: Adjust merchant quota safely
- **Traces:** ST-002 (JTBD-01, JRN-01/#3–4)
- **Goal:** admin changes quota without invalidating committed cards
- **Entry points:** dashboard quota card → “Ajustar cupo”; business row → “Gestionar”
- **Success exit:** new assignment and remaining quota are visible with audit evidence
- **Task analysis:**
  1. Open quota dialog with current assignment and issued/reserved/returned counts.
  2. Enter new total; system previews/validates minimum safe value.
  3. Save and see success or actionable constraint.
- **Rejected shape:** allow any number then show broken negative availability; rejected because prevention is safer than cleanup.
- **Flow:**
```mermaid
flowchart TD
  A[Screen: Dashboard or Businesses] --> B[Screen: Quota dialog]
  B -->|target below committed| E[Error: show minimum safe quota]
  E --> B
  B -->|valid target| C{Save succeeds?}
  C -->|yes| D[Screen: Updated quota and ledger]
  C -->|no| F[Error + retry, input preserved]
  F --> B
```
- **Screens traversed:**
  | Screen | States used here |
  |---|---|
  | SCR-01 Dashboard | success |
  | SCR-02 Businesses | success |
- **Practice compliance:** PRN-05 applied (floor computed from committed cards); PRN-06 adapted (ledger totals shown in dialog); PRN-09 applied (rejected reduction includes safe minimum); BP-174 adapted (no destructive change is applied).

## FLW-03: Issue a batch within available quota
- **Traces:** ST-003 (JTBD-02, JRN-02/#1–3)
- **Goal:** business issues physical cards without exceeding allowance
- **Entry points:** business dashboard → “Emitir tarjetas”; Cards → “Emitir nuevo lote”
- **Success exit:** complete batch created and remaining count decremented once
- **Task analysis:**
  1. Read available quota beside the issue action.
  2. Enter quantity (1–500); confirm.
  3. See batch success or a recoverable insufficient-quota error.
- **Rejected shape:** reserve quota in browser and complete later; rejected because abandoned reservations create confusion in the MVP. A formal reservation lifecycle can be introduced with a timeout in phase 2.
- **Flow:**
```mermaid
flowchart TD
  A[Screen: Dashboard or Cards] --> B[Screen: Issue batch dialog]
  B -->|quantity invalid or exceeds quota| E[Inline error + keep input]
  E --> B
  B -->|valid quantity| C{Atomic issue succeeds?}
  C -->|yes| D[Screen: New batch and updated quota]
  C -->|no / concurrent request| F[Conflict message + refresh quota]
  F --> B
```
- **Screens traversed:**
  | Screen | States used here |
  |---|---|
  | SCR-01 Dashboard | success |
  | SCR-03 Cards | empty, loading, error, success |
  | SCR-04 Issue batch dialog | success, error |
- **Practice compliance:** PRN-01 adapted (live quota beside action); PRN-05 applied (1–500 and server-side lock); PRN-09 applied (shows current available count); BP-216..227 applied (quota as primary operational metric).

## FLW-04: Claim physical card by QR or series
- **Traces:** ST-004 (JTBD-03, JRN-03/#2–4)
- **Goal:** recipient activates a card without an account
- **Entry points:** signed QR URL; future verified SUN/NFC URL; `/claim` manual-series entry
- **Success exit:** card is active and customer receives a private web-card link that can be saved to the phone home screen
- **Task analysis:**
  1. Open claim link or claim page.
  2. Confirm registration; if scan fails, enter visible series.
  3. Receive success or generic consumed/expired message.
- **Rejected shape:** create customer account before card registration; rejected because claim must not require account creation.
- **Flow:**
```mermaid
flowchart TD
  A[Public QR/NFC URL or /claim] --> B[Screen: Claim card]
  B -->|valid unused token/series + phone| C{Atomic claim succeeds?}
  C -->|yes| D[Screen: Digital web card]
  C -->|already claimed or expired| E[Generic unavailable message, no PII]
  E --> B
  C -->|network error| F[Retry, keep route/input]
  F --> B
  B -->|QR/NFC unavailable| G[Enter printed series]
  G --> B
```
- **Screens traversed:**
  | Screen | States used here |
  |---|---|
  | SCR-05 Claim | loading, error, success, already registered |
  | SCR-09 Web card | loading, error, success |
- **Practice compliance:** PRN-03 applied (manual fallback); PRN-05 applied (single-use, rate-limited token and duplicate-phone hash); PRN-09 applied (neutral recovery); PRN-24 applied (no joke around access/reward loss); BP-136..138 adapted (keyboard form and semantic live errors).

## FLW-05: Personalize the loyalty rule and card
- **Traces:** ST-005, ST-006 (JTBD-02, JRN-02/#1–2)
- **Goal:** merchant chooses the number of stamps and the discount percentage, then previews the loyalty card
- **Entry points:** Personalización navigation
- **Success exit:** preview shows the selected 5/10 stamp threshold and percentage; a signed-in business saves a new immutable rule version
- **Task analysis:**
  1. Choose 5 or 10 stamps.
  2. Set discount from 1–100 percent.
  3. Review the live preview and save the rule.
- **Rejected shape:** keep analytics as a primary tab and hide the reward rule in settings; rejected because the threshold/discount directly determines the card customers receive and should be the first personalization control.
- **Flow:**
```mermaid
flowchart TD
  A[Screen: Personalización] --> B[Choose 5 or 10 stamps]
  B --> C[Set discount percentage]
  C --> D[Preview updates]
  D -->|invalid percentage| E[Inline error + preserve input]
  E --> C
  D -->|save| F{Business session?}
  F -->|yes| G[Create immutable rule version]
  F -->|demo/admin| H[Explain account needed or local draft]
```
- **Screens traversed:**
  | Screen | States used here |
  |---|---|
  | SCR-06 Design editor | success, warning |
- **Practice compliance:** PRN-05 applied (5/10 threshold and 1–100 bounds); PRN-06 applied (preview next to rule); PRN-11 adapted (identity, content, fields, reward and QR separated into tabs); PRN-23 applied (wallet preview labelled approximate).

## FLW-06: Record visits and redeem a milestone discount
- **Traces:** ST-006 (JTBD-02, JRN-02/#3–5)
- **Goal:** staff records one visit and applies an earned percentage discount to a later purchase
- **Entry points:** business/POS marks a card visit; business/POS enters a card series and purchase amount to redeem an earned reward.
- **Success exit:** visit count advances once; at 5 or 10 visits a reward credit is added; a future purchase consumes one credit and applies the configured percent.
- **Task analysis:**
  1. Staff reads/scans the card series at a qualifying visit.
  2. Staff records visit with an idempotency key and sees stamps/reward credits.
  3. At a later purchase, staff enters purchase amount and applies one available reward.
- **Rejected shape:** apply the discount on the same visit that completes the threshold; rejected because the selected rule is “next purchase” and lets the customer earn at the end of one visit and redeem on a later one.
- **Flow:**
```mermaid
flowchart TD
  A[Screen: Visits / POS] --> B[Scan or enter series]
  B --> C{Active card belongs to this business?}
  C -->|no| E[Generic unavailable error + rescan]
  E --> B
  C -->|yes| D[Add one visit atomically]
  D --> F{Threshold reached?}
  F -->|no| G[Show stamps remaining]
  F -->|yes| H[Add reward credit and show discount]
  H --> I[Future purchase: enter amount]
  I --> J{Reward credit available?}
  J -->|no| E
  J -->|yes| K[Apply percent once, record canje]
```
- **Screens traversed:**
  | Screen | States used here |
  |---|---|
  | SCR-03 Cards / loyalty panel | empty, loading, error, success |
- **Practice compliance:** PRN-05 applied (server checks card ownership, state, idempotency and reward balance); PRN-09 applied (show retry/re-scan recovery); PRN-24 applied (neutral errors for access/discount); BP-216..227 adapted (visits/rewards as glanceable metrics).
- **Scope note:** APIs and database transaction are implemented; a POS form and production wallet push are future UI/integration work.

## FLW-07: Mark a visit with the business QR
- **Traces:** ST-007 (JTBD-04, JRN-03/#5)
- **Goal:** customer scans the business's live QR, enters the card series, and adds one stamp without an account
- **Entry points:** business dashboard → dynamic “QR para marcar visitas”; camera opens `/visit?challenge=…`
- **Success exit:** card progress advances once and customer sees the next stamp target or discount earned
- **Task analysis:**
  1. Scan the current QR shown by the business.
  2. Enter the visible card series.
  3. See the visit counted or a clear expiry/duplicate/cooldown message.
- **Rejected shape:** permanent static QR that increments visits on every open; rejected because copied links could farm stamps without a real visit.
- **Flow:**
```mermaid
flowchart TD
  A[Screen: Business dashboard / Cards] -->|display current QR| B[Dynamic business QR]
  B -->|scan| C[Screen: Mark a visit]
  C -->|enter card series| D{Signed QR current and card active?}
  D -->|no / expired| E[Explain expiry + ask business for fresh QR]
  E --> B
  D -->|yes| F{Card already used this QR or in 12h cooldown?}
  F -->|yes| G[No extra stamp + explain]
  F -->|no| H[Add stamp atomically]
  H --> I[Show progress or unlocked discount]
```
- **Screens traversed:**
  | Screen | States used here |
  |---|---|
  | SCR-03 Cards / business QR | loading, error, success |
  | SCR-08 Mark a visit | loading, empty, error, success |
- **Practice compliance:** PRN-05 applied (signed short-lived QR, per-card replay and cooldown checks); PRN-09 applied (expired code recovery asks for a new QR); PRN-24 applied (neutral copy if reward access is blocked); privacy adapted (no account or personal data collected).
- **Decision note:** initial cooldown is one customer-QR stamp per card every 12 hours; adjust after observing actual merchant traffic.
