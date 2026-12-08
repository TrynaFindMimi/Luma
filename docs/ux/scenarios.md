<!-- Managed with super-ux (ux-contract v4). Update in the same change as any user-facing behavior change. -->
# Luma Rewards — Scenarios

## Index
| ID | Title | Feature | Persona | Traces | Status | Last audit |
|---|---|---|---|---|---|---|
| SCN-001 | Admin creates business and initial quota | business administration | P-01 | ST-001, FLW-01 (JTBD-01, JRN-01/#2) | validated | — |
| SCN-002 | Admin safely adjusts quota | quota ledger | P-01 | ST-002, FLW-02 (JTBD-01, JRN-01/#3–4) | validated | — |
| SCN-003 | Business issues a batch within quota | card issuance | P-02 | ST-003, FLW-03 (JTBD-02, JRN-02/#1–3) | validated | — |
| SCN-004 | Customer claims a card once | card registration | P-03 | ST-004, FLW-04 (JTBD-03, JRN-03/#2–4) | validated | — |
| SCN-005 | Business personalizes loyalty reward | personalization | P-02 | ST-005, ST-006, FLW-05 (JTBD-02, JRN-02/#1–2) | validated | — |
| SCN-006 | Business records visits and redeems a discount | loyalty reward | P-02 | ST-006, FLW-06 (JTBD-02, JRN-02/#3–5) | validated | — |
| SCN-007 | Customer marks a visit from the business QR | customer visit | P-03 | ST-007, FLW-07 (JTBD-04, JRN-03/#5) | validated | — |

## Personas

Personas and jobs are specified in [`foundation.md`](foundation.md). The brief defines roles and tasks; personal context and pain-frequency remain assumptions until observed.

## business administration

### SCN-001: Admin creates business and initial quota
- **Persona:** P-01
- **Feature:** business administration
- **Traces:** ST-001, FLW-01 (JTBD-01, JRN-01/#2)
- **Entry point:** signed-in admin opens Dashboard or Businesses.
- **Preconditions:** admin role; unique business slug; PostgreSQL available.
- **Steps:**
  1. Admin selects “Añadir negocio” -> system opens the create form.
  2. Admin enters a name and confirms -> system creates the business and initial allocation in one transaction.
  3. Admin returns to the list -> system shows the new business and its assigned/available quota.
- **Expected result:** the new business is visible with its initial quota and ledger entry.
- **Alt paths:** admin opens the form from Businesses instead of Dashboard -> same form and result.
- **UI elements:** Dashboard, Businesses, “Añadir negocio”, “Nuevo negocio”, business name field, confirm button, success toast.
- **States covered:** loading, empty, error, success.
- **Errors & recovery:** duplicate slug -> preserve form and ask admin to retry; database failure -> no partial business/quota and show retry; expired/no admin session -> redirect to login.
- **Status:** validated
- **Coverage:** `components/dashboard.tsx:1`, `app/api/businesses/route.ts:1`
- **Product:** unobserved

### SCN-002: Admin safely adjusts quota
- **Persona:** P-01
- **Feature:** quota ledger
- **Traces:** ST-002, FLW-02 (JTBD-01, JRN-01/#3–4)
- **Entry point:** Dashboard quota card or Businesses row.
- **Preconditions:** signed-in admin; business exists and is active.
- **Steps:**
  1. Admin selects “Ajustar cupo” -> system shows assigned, issued, reserved and returned counts.
  2. Admin enters a target and saves -> system locks the quota row and checks committed cards.
  3. Admin sees the result -> system shows updated availability and records the actor/change in the ledger.
- **Expected result:** valid quota changes are saved; existing issued cards remain valid.
- **Alt paths:** admin sets the same number -> no adjustment movement is written and current quota remains.
- **UI elements:** quota card, “Ajustar cupo”, numeric field, save/cancel buttons, inline error, ledger disclosure, toast.
- **States covered:** loading, error, success.
- **Errors & recovery:** target below issued+reserved−returned -> reject and display minimum safe value; concurrent change -> transaction re-reads locked row and rejects safely; API unavailable -> preserve input and retry.
- **Status:** validated
- **Coverage:** `components/dashboard.tsx:1`, `app/api/businesses/[id]/quota/route.ts:1`
- **Product:** unobserved

## card issuance

### SCN-003: Business issues a batch within quota
- **Persona:** P-02
- **Feature:** card issuance
- **Traces:** ST-003, FLW-03 (JTBD-02, JRN-02/#1–3)
- **Entry point:** business dashboard or Cards tab.
- **Preconditions:** signed-in business account; business active; quota is available.
- **Steps:**
  1. Business user opens “Emitir tarjetas” -> system shows the current available count and quantity range.
  2. User enters 1–500 cards and confirms -> system locks quota, validates availability, creates batch/cards/tokens/ledger/audit atomically.
  3. User sees the completed batch -> system reflects the reduced available count.
- **Expected result:** one complete batch is issued and quota is never exceeded.
- **Alt paths:** user opens the flow from Cards instead of Dashboard -> same dialog and result.
- **UI elements:** available quota, issue action, quantity field, confirm/cancel, batch table, status message.
- **States covered:** loading, empty, error, success.
- **Errors & recovery:** quantity invalid -> inline range; insufficient quota or concurrent issue -> show updated available quantity and preserve input; zero quota -> block action and suggest asking admin; network failure -> do not claim issuance succeeded.
- **Status:** validated
- **Coverage:** `components/dashboard.tsx:1`, `lib/issuance.ts:1`, `app/api/batches/route.ts:1`
- **Product:** unobserved

## card registration

### SCN-004: Customer claims a card once
- **Persona:** P-03
- **Feature:** card registration
- **Traces:** ST-004, FLW-04 (JTBD-03, JRN-03/#2–4)
- **Entry point:** signed QR URL; `/claim` manual series field; future validated NFC SUN URL.
- **Preconditions:** token valid and unconsumed, or series corresponds to an inactive card; no account required.
- **Steps:**
  1. Customer opens the link or enters the printed series -> system validates the route/input and requests a phone number in international format.
  2. Customer confirms -> system checks the per-business phone hash for duplicates, consumes the token and activates the card atomically.
  3. Customer opens the private web-card link -> system shows stamps, rewards and the card QR with a home-screen save guide.
- **Expected result:** the card becomes active once, a second card for the same phone/business is blocked, and the customer can save a web card without an account.
- **Alt paths:** QR/NFC cannot be scanned -> customer selects manual entry and types the series; system consumes the same registration token.
- **UI elements:** claim page, register button, series field when needed, phone field, privacy note, duplicate-card message, web-card link, inline error and success state.
- **States covered:** loading, error, success.
- **Errors & recovery:** token invalid/expired -> explain link is no longer valid without showing holder details; phone already associated -> say a loyalty card already exists for that number in the business without revealing its series; already consumed -> generic “Esta tarjeta ya fue registrada”; network issue -> preserve input and retry; rate limit -> wait and try later.
- **Status:** validated
- **Coverage:** `components/claim-page.tsx:1`, `lib/claim.ts:1`, `app/api/claim/route.ts:1`
- **Product:** unobserved

## design editor

### SCN-005: Business personalizes loyalty reward
- **Persona:** P-02
- **Feature:** personalization
- **Traces:** ST-005, ST-006, FLW-05 (JTBD-02, JRN-02/#1–2)
- **Entry point:** Personalización navigation in business workspace.
- **Preconditions:** business has a reward program; account is a business role to publish a rule.
- **Steps:**
  1. Business user selects 5 or 10 stamps -> system updates the card preview and reward description.
  2. User sets a discount percentage from 1 to 100 -> system updates the visible percentage in the preview.
  3. User saves -> system creates an immutable reward-program version for future cards.
- **Expected result:** the chosen stamp threshold and discount are clear in the preview and saved as the current program rule.
- **Alt paths:** demo/admin user tries to save -> system explains that only the business account can change this rule; existing issued cards keep their pinned version.
- **UI elements:** Personalización tab, 5/10 selector, percentage field, preview, “Guardar personalización” button, version badge, account-required message.
- **States covered:** loading, error, success.
- **Errors & recovery:** invalid percent -> inline bounds 1–100 and preserve value; API unavailable -> do not claim rule saved; expired session -> login and retry; wallet preview is still approximate until Wallet connection.
- **Status:** validated
- **Coverage:** `components/dashboard.tsx:1`, `app/api/reward-program/route.ts:1`
- **Product:** unobserved

## loyalty reward

### SCN-006: Business records visits and redeems a discount
- **Persona:** P-02
- **Feature:** loyalty reward
- **Traces:** ST-006, FLW-06 (JTBD-02, JRN-02/#3–5)
- **Entry point:** business/POS visit action or reward redemption action.
- **Preconditions:** business has a reward program of 5 or 10 visits and a percentage discount; card is active and belongs to the business.
- **Steps:**
  1. Staff scans/enters a card series and submits a visit with a unique idempotency key -> system records one visit and displays stamps remaining.
  2. On the fifth or tenth qualifying visit -> system creates a reward credit for the configured percentage, carries excess visits into the next cycle, and displays the newly earned reward.
  3. On a later purchase, staff submits the card and purchase amount -> system locks the card, applies one credit, records the discount, and reports the amount saved.
- **Expected result:** visits advance once, threshold rewards can be banked, and each reward credit is applied to only one future purchase.
- **Alt paths:** request is retried with the same idempotency key -> system returns the original visit/redemption result without double-counting; more than one visit threshold is crossed -> system creates the corresponding number of credits and keeps leftover stamps.
- **UI elements:** visit action, card series, purchase amount, idempotency key (generated by POS/client), stamps progress, reward availability, discount result.
- **States covered:** loading, empty, error, success.
- **Errors & recovery:** unknown/inactive card -> generic message and rescan; wrong business -> generic unavailable result; no reward available -> explain next stamp target; invalid purchase amount -> correct amount and retry; concurrent/repeated request -> same result, no duplicate; rate limit -> wait and retry.
- **Status:** validated
- **Coverage:** `lib/loyalty-service.ts:1`, `app/api/visits/route.ts:1`, `app/api/rewards/redeem/route.ts:1`
- **Product:** unobserved

## customer visit

### SCN-007: Customer marks a visit from the business QR
- **Persona:** P-03
- **Feature:** customer visit
- **Traces:** ST-007, FLW-07 (JTBD-04, JRN-03/#5)
- **Entry point:** customer scans the business's QR and opens `/visit?challenge=…`.
- **Preconditions:** business has a live visit QR; customer has an activated card and can read its printed series.
- **Steps:**
  1. Customer scans the QR -> system opens the visit page and shows the card-series field.
  2. Customer enters the series and confirms -> system validates the signed QR, business, active card and replay/cooldown rules.
  3. Customer sees the outcome -> system shows a new stamp or tells them when to request a fresh QR.
- **Expected result:** one qualifying customer QR scan adds exactly one stamp without account creation or personal data.
- **Alt paths:** QR expired -> customer returns to the business for a refreshed code; already used -> page confirms the visit is already counted; cooldown active -> page explains that the card can earn another QR stamp later.
- **UI elements:** business QR, `/visit` page, series field, “Marcar mi visita” action, loading/result state, stamp progress.
- **States covered:** loading, empty, error, success.
- **Errors & recovery:** invalid/expired signature -> no stamp, ask the business to refresh; unknown/inactive card -> preserve series and check digits; rate limit -> wait and retry; cooldown -> wait 12 hours or use the business's permitted staff flow.
- **Status:** validated
- **Coverage:** `components/customer-visit-page.tsx:1`, `app/api/visit-claim/route.ts:1`, `lib/loyalty-service.ts:1`
- **Product:** unobserved
