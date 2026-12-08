<!-- Managed with super-ux (ux-contract v4). The WHY layer: update when understanding of users changes. -->
# Luma Rewards — Foundation

## Evidence and assumptions

- **Brief evidence:** roles, cupos, physical cards, QR/NFC, wallet, design, reporting (removed from the current MVP by product direction), security and proximity requirements come from the product brief dated 2026-12-01.
- **Assumptions to validate with operators/merchants:** first country Spain/EUR; up to 100 businesses initially; a 1–500-card batch; merchants want a no-code editor; recipients should claim without an account. No interviews, support tickets or usage data are available yet.
- **Risk:** series is printed beside the one-use QR and is therefore a fallback credential, not a second factor. High-value cards may need a concealed PIN or proof-of-possession.

## 1. Personas

### P-01: Plataforma admin
Operates the rewards platform, provisions merchants, manages their card allocation and needs an auditable global view. The role and responsibilities are explicit in the brief; the exact size of the operations team is unknown.

### P-02: Responsable del negocio
Owns card issuance and brand presentation for one merchant, monitors available allocation and wants to know what is being redeemed. Role and jobs are explicit; technical confidence and business size are assumptions.

### P-03: Cliente con tarjeta física
Receives a printed card and wants to register it quickly from QR/NFC without creating an account. This is a brief-defined role; device mix and accessibility needs remain unobserved.

## 2. Jobs to Be Done

### JTBD-01: Keep card allocation under control
- **Statement:** When a merchant needs more cards, I want to assign or adjust a safe allocation, so I can support growth without issuing beyond platform capacity or invalidating cards already made.
- **Personas:** P-01
- **Type:** functional
- **Forces:** push: manual quota tracking is error-prone; pull: per-merchant usage and ledger; anxiety: a reduction might break cards already in circulation; habit: spreadsheet-based reconciliation.
- **Success metric:** zero successful batches above available quota; every allocation change attributable to an actor and timestamp.

### JTBD-02: Reward repeat visits
- **Statement:** When customers return to my business, I want each eligible visit to advance a clear reward card and earn a useful discount after a chosen milestone, so customers have a reason to return and staff can apply the reward consistently.
- **Personas:** P-02
- **Type:** functional
- **Forces:** push: paper punch cards are easy to lose or fake; pull: wallet-ready progress and a simple discount; anxiety: staff may miscount visits or customers may not understand when the reward applies; habit: stamp cards and POS receipts.
- **Success metric:** every valid visit advances once; reward is earned at the configured visit threshold and redeemed no more than once per reward credit.

### JTBD-03: Claim the reward I received
- **Statement:** When I receive a physical reward card, I want to register it using its QR, NFC tap, or printed series, so I can use it without creating an account.
- **Personas:** P-03
- **Type:** functional
- **Forces:** push: carrying another plastic card; pull: quick QR/NFC registration and a web card saved on the home screen; anxiety: QR does not scan or someone else claims it; habit: keep the physical card.
- **Success metric:** a valid card is registered once; retries reveal no cardholder information; failed scans have a manual recovery path.

### JTBD-04: Mark a visit without an account
- **Statement:** When I visit a participating business, I want to scan its current visit QR and add a stamp to my physical card, so I can progress toward the reward without signing up or handing over personal details.
- **Personas:** P-03
- **Type:** functional
- **Forces:** push: paper punch cards are easy to lose; pull: visible progress to a reward; anxiety: a QR may be stale or fail; habit: show the physical card at checkout.
- **Success metric:** one valid scan adds at most one stamp per card in the cooldown window and reveals no personal information.

## 3. Customer journeys

### JRN-01: P-01 — Keep card allocation under control (JTBD-01)
| # | Stage | User action | Touchpoint | Emotion (1-5) | Pain | Opportunity |
|---|---|---|---|---:|---|---|
| 1 | Need | Merchant asks for cards | Email / operations | 2 | Current allowance is hard to verify (assumed) | Show remaining vs committed at a glance |
| 2 | Provision | Admin creates merchant and allocation | Admin dashboard | 3 | Risk of typos or oversubscription | Atomic save and validation |
| 3 | Monitor | Admin reviews ledger and usage | Dashboard / audit | 4 | Changes need attribution | Append-only actor/time history |
| 4 | Adjust | Admin raises or safely reduces allocation | Quota form | 3 | Reduction might invalidate cards | Reject below committed count with recovery value |
| 5 | Reconcile | Admin follows up on disputes | Audit export (future) | 3 | No global evidence trail | Searchable global audit |

### JRN-02: P-02 — Reward repeat visits (JTBD-02)
| # | Stage | User action | Touchpoint | Emotion (1-5) | Pain | Opportunity |
|---|---|---|---|---:|---|---|
| 1 | Prepare | Decide a batch size and design | Campaign planning | 3 | Remaining quota may be unclear | Surface available count next to action |
| 2 | Issue | Submit the batch | Business dashboard | 3 | Concurrent users can overshoot (assumed) | Lock quota row and issue all-or-nothing |
| 3 | Visit | Staff records a qualifying visit | POS / business panel | 4 | Paper stamps can be lost or forged | Increment stamps once with idempotent visit |
| 4 | Reward | Customer reaches 5 or 10 visits | Web card / wallet (future) | 5 | Reward timing may be unclear | Show threshold and percent; carry leftover stamps |
| 5 | Redeem | Staff applies the earned discount later | POS / business panel | 5 | Duplicate discount or unclear amount | Consume one reward credit and record savings |

### JRN-03: P-03 — Claim a physical card (JTBD-03)
| # | Stage | User action | Touchpoint | Emotion (1-5) | Pain | Opportunity |
|---|---|---|---|---:|---|---|
| 1 | Receive | Take a physical card | Merchant | 4 | Unsure what to do next | Clear QR instruction and visible series |
| 2 | Register | Scan QR or tap NFC | Claim page | 3 | Small/damaged QR or no NFC support | One shared claim route plus manual fallback |
| 3 | Confirm | Register without account | Claim page | 4 | Fear of data collection or duplicate use | State no account required, one-time token |
| 4 | Keep | Open the digital card and save it to the home screen | `/card` mobile web card | 5 | Re-finding the card may be difficult | Give a private home-screen shortcut with current stamps |
| 5 | Visit | Scan the business QR and mark a visit | `/visit` page / business QR | 4 | QR may have expired or a card may be scanned twice | Short-lived QR, per-card replay guard and series fallback |
| 6 | Return | Use an earned discount later | `/card` / merchant counter | 4 | Card progress may be stale | Refresh the web card from the server on open |

## 4. User stories

### ST-001: Provision a merchant allocation
- **Story:** As P-01, I want to create a merchant with an initial card quota, so that the merchant can start issuing within a known limit.
- **Traces:** JTBD-01, JRN-01/#2
- **Acceptance criteria:**
  - Given an admin session, when valid merchant details and a non-negative integer quota are submitted, then the merchant and initial ledger entry are visible.
  - Given a duplicate slug, when the admin submits, then no duplicate merchant is created and the form offers a correction.
- **Priority:** must
- **Status:** proposed
- **Product:** unobserved

### ST-002: Adjust quota without invalidating cards
- **Story:** As P-01, I want to change a merchant's assigned quota, so that allocation follows demand while existing cards remain valid.
- **Traces:** JTBD-01, JRN-01/#3–4
- **Acceptance criteria:**
  - Given issued/reserved cards, when the admin reduces below committed quantity, then the change is rejected with the minimum safe quota.
  - Given a valid change, when saved, then the ledger records actor, time, quantity and reason.
- **Priority:** must
- **Status:** proposed
- **Product:** unobserved

### ST-003: Issue a batch within quota
- **Story:** As P-02, I want to issue a whole batch within remaining quota, so that physical reward cards can be distributed without over-issuing.
- **Traces:** JTBD-02, JRN-02/#1–3
- **Acceptance criteria:**
  - Given available quota `n`, when `q ≤ n` cards are requested, then exactly `q` cards and one batch are created.
  - Given `q > n` or simultaneous requests, when the batch is submitted, then the total committed count never exceeds the assigned quota and the rejected request shows the remaining amount.
- **Priority:** must
- **Status:** proposed
- **Product:** unobserved

### ST-004: Claim card once
- **Story:** As P-03, I want to register by QR or series without an account, so that I can access the reward easily and safely.
- **Traces:** JTBD-03, JRN-03/#2–3
- **Acceptance criteria:**
  - Given a valid unused token, when the recipient registers, then the card becomes active and the token is consumed.
  - Given a consumed/expired/unknown token, when retried, then no holder data is revealed and the page offers a safe recovery path.
- **Priority:** must
- **Status:** proposed
- **Product:** unobserved

### ST-005: Personalize and preview a loyalty card
- **Story:** As P-02, I want to choose the stamp threshold and discount percentage and preview my card, so that the reward matches my business and is clear to customers.
- **Traces:** JTBD-02, JRN-02/#1–2
- **Acceptance criteria:**
  - Given the program editor, when the business chooses 5 or 10 stamps and a percentage from 1–100, then the preview shows that exact reward.
  - Given a saved program rule, when a new card is issued, then it uses that immutable rule version.
- **Priority:** should
- **Status:** proposed
- **Product:** unobserved

### ST-006: Advance visits and redeem a reward
- **Story:** As P-02, I want to record a visit and apply an earned percentage discount to a later purchase, so that the reward is clear to staff and customer and cannot be double-used.
- **Traces:** JTBD-02, JRN-02/#3–4
- **Acceptance criteria:**
  - Given a card with fewer than the required visits, when a valid visit is recorded, then exactly one stamp is added.
  - Given a card reaching 5 or 10 visits, when the threshold is met, then a reward credit for the configured percent is available for a future purchase.
  - Given a reward credit, when staff redeems it, then the discount is calculated from the purchase amount and the same reward cannot be applied twice.
- **Priority:** must
- **Status:** proposed
- **Product:** unobserved

### ST-007: Mark visit from the business QR
- **Story:** As P-03, I want to scan the business's current QR and add a stamp to my card without an account, so I can keep progressing toward the discount.
- **Traces:** JTBD-04, JRN-03/#5
- **Acceptance criteria:**
  - Given an active card and current business QR, when the customer submits its visible series, then one stamp is added.
  - Given an expired QR, repeated scan, or a card already stamped within the cooldown, when submitted, then no extra stamp is added and the page explains recovery.
- **Priority:** must
- **Status:** proposed
- **Product:** unobserved

## 5. Design tooling
- **Figma:** disabled
- **Figma file:** none supplied

## 6. Product mechanics
- **Personalization:** rule-based (merchant-selected card design and visible fields)
- **Engagement mechanics:** repeat-visit stamps and threshold reward credits; no streaks or leaderboards
- **Accessibility regime:** none stated — MVP targets semantic controls, keyboard access, visible focus, contrast and reduced motion; jurisdiction-specific compliance needs confirmation
