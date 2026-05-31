# EPIC-08 — Lender Product & Criteria Resource Module

**Goal:** Lenders can publish products with versioned criteria and toggle appetite, so the matching engines have something to match against.

**Depends on:** EPIC-04, EPIC-06.

**Deliverables:**

- `lender_products` CRUD endpoints with org scoping.
- Versioned criteria: every edit appends a new `lender_product_criteria_versions` row.
- Product status state machine + appetite toggle.
- Lender Product Criteria Editor screen with inline validation.
- Version history drawer.
- E2E test.

---

## Tasks

### EPIC-08-T01 · Lender product CRUD endpoints

**Description:**
Implement `apps/api/src/modules/lender-products/` exposing `GET /v1/lender-products` (scoped to caller's org unless admin), `GET /v1/lender-products/:id`, `POST /v1/lender-products` (creates in `draft` with an initial criteria version), `PATCH /v1/lender-products/:id` (non-criteria fields only — name, pricing summary, description), `POST /v1/lender-products/:id/criteria` (creates a new criteria version — see T02), `POST /v1/lender-products/:id/archive`. Validation via `LenderProductSchema` from contracts. Every write emits an `audit_event`.

**Acceptance Criteria:**

- [ ] `POST /v1/lender-products` requires `lenderOrgId` matching caller's org unless caller is `platform_admin`; mismatched orgId returns 403.
- [ ] Creating a product also creates exactly one row in `lender_product_criteria_versions` with `effective_from = now()` and `effective_to = null`.
- [ ] `GET /v1/lender-products/:id` returns the product with its currently-active criteria version embedded.
- [ ] Listing as a `lender_user` returns only the caller's org's products.
- [ ] Archiving a product transitions status and prevents further criteria-version writes — verified by integration test.
- [ ] Coverage on the module is ≥ 90 %.

**Technical Notes:**
The "criteria" of a product is not stored on the product row — it lives in the version table and is joined at read time. The active version is the one with `effective_to IS NULL`.

**Dependencies:** EPIC-06-T05.

**Complexity:** M

---

### EPIC-08-T02 · Versioned criteria writes

**Description:**
Implement criteria versioning. `POST /v1/lender-products/:id/criteria` takes a full `ProductCriteria` body, validates it, and performs (in one transaction): (a) updates the prior active version's `effective_to = now()`, (b) inserts a new row with `effective_from = now()` and `effective_to = null`. Reading "the product as it was on a given date" is `SELECT * FROM lender_product_criteria_versions WHERE product_id = X AND effective_from <= D AND (effective_to IS NULL OR effective_to > D)`. The matching engines (EPIC-10+) always read criteria via this query using the match run's start time as `D`.

**Acceptance Criteria:**

- [ ] Posting a new criteria version creates exactly one new row and closes exactly one prior row — verified by row-count assertion inside a transaction.
- [ ] Concurrent criteria writes on the same product (two requests in parallel) result in exactly one new active row — the other returns 409 `error.code = "CRITERIA_VERSION_CONFLICT"` (DB-level UNIQUE on `(product_id, effective_to IS NULL)` partial index).
- [ ] Reading the product at a historical date returns the criteria that were active on that date — covered by integration test with multiple versions.
- [ ] The criteria version row stores `createdBy` (user id) and references back via `audit_events.subject_id`.
- [ ] 100 % branch coverage on the version-write transaction.

**Technical Notes:**
Use a partial unique index `CREATE UNIQUE INDEX ... ON lender_product_criteria_versions (product_id) WHERE effective_to IS NULL;` so only one open version per product can exist at a time. This makes concurrent writes safe at the DB layer.

**Dependencies:** EPIC-08-T01.

**Complexity:** M

---

### EPIC-08-T03 · Product status state machine and appetite toggle

**Description:**
Implement product status transitions: `draft → active`, `active → paused`, `paused → active`, `active → archived`, `paused → archived`. Implement `POST /v1/lender-products/:id/appetite` with body `{ on: boolean, reason?: string }`. Appetite is a separate boolean from status — a product can be `active` with `appetite: off` (still visible but not matching). Status and appetite are both consulted by the eligibility engine (EPIC-10). Each transition / toggle writes an audit event.

**Acceptance Criteria:**

- [ ] `transitionProductStatus("draft", "paused")` returns `INVALID_STATUS_TRANSITION`.
- [ ] Setting appetite to `off` does not change status but is persisted and audited with the reason.
- [ ] A product with `status: paused` AND `appetite: on` is treated by EPIC-10 as ineligible (verified by EPIC-10's integration test referencing this product).
- [ ] A product with `status: archived` cannot have its appetite toggled — `POST /appetite` returns 409.
- [ ] 100 % branch coverage on the state-machine and appetite-toggle functions.
- [ ] An audit event of type `product.appetite_changed` is emitted on every toggle with `from`, `to`, `reason` in payload.

**Technical Notes:**
Status and appetite serve different purposes. Status is a lifecycle marker; appetite is a soft "we're not buying this week" flag.

**Dependencies:** EPIC-08-T01.

**Complexity:** S

---

### EPIC-08-T04 · Lender Product Criteria Editor screen

**Description:**
Implement `apps/web/src/portals/lender/products/` — list page and an editor screen. Editor uses React Hook Form + Zod with `LenderProductSchema` from contracts, showing every criteria field grouped: loan size band (money inputs), term band (number inputs), LTV cap (slider 0–100 with input), loan types (multi-select), regions (combobox multi-select), borrower types (checkbox group), exclusions (textarea or chip input). Inline validation warnings appear under each field. Saving creates a new criteria version via `POST /v1/lender-products/:id/criteria`. A status badge (`<LoanStatusBadge>` analogue) and an `<Toggle>` for appetite live in the header.

**Acceptance Criteria:**

- [ ] Editing the loan size min to a value greater than max shows an inline error and disables Save.
- [ ] Saving a valid edit calls the API and on success refreshes the screen to the new version with a `Toast` confirming.
- [ ] Toggling appetite from on to off prompts for a reason in a Modal; cancel discards.
- [ ] The header shows the current criteria version number (`v3`) with a tooltip "Effective since <date>".
- [ ] axe-core test passes with zero violations.
- [ ] Keyboard-only editing complete: every field, slider, multi-select, save button reachable and operable.

**Technical Notes:**
The slider for LTV is the `Input` numeric variant + a native range slider styled with tokens. Multi-select for regions uses the `Combobox` async variant fed by a region list endpoint.

**Dependencies:** EPIC-04-T05, EPIC-04-T06, EPIC-08-T01.

**Complexity:** L

---

### EPIC-08-T05 · Version history drawer

**Description:**
Implement a Drawer (EPIC-04-T07) accessible from the editor header showing the full criteria-version history for the product. Each entry: version number, effective dates, author, summary diff against the prior version (fields that changed). Diff is computed client-side by comparing two `ProductCriteria` snapshots and showing a per-field before/after table.

**Acceptance Criteria:**

- [ ] Drawer opens with the latest version expanded and prior versions collapsed.
- [ ] Expanding a prior version shows its diff against the version before it; the oldest version shows "Initial" with no diff.
- [ ] Each entry shows the author's display name and email.
- [ ] Closing the drawer returns focus to the version-number element that opened it.
- [ ] axe-core test passes.
- [ ] Drawer is keyboard-traversable: Tab cycles through expand/collapse buttons; Escape closes.

**Technical Notes:**
Diff is computed in a pure function `diffCriteria(a, b): CriteriaDiff` in `packages/domain/src/products/`. Reused by the audit viewer in EPIC-15.

**Dependencies:** EPIC-08-T04.

**Complexity:** M

---

### EPIC-08-T06 · E2E: lender creates product, edits criteria, toggles appetite

**Description:**
Author a Playwright E2E test driving the full lender happy path: sign in as `lender_admin`, create a new product, fill criteria, save (creates v1), edit a criterion, save (creates v2), open version history, see v1 → v2 diff, toggle appetite off with a reason, see the badge update, refresh, assert state persisted.

**Acceptance Criteria:**

- [ ] Test completes in under 90 s on CI.
- [ ] Test passes 10 consecutive runs locally.
- [ ] Asserts both criteria-version rows exist in DB via API call after each save.
- [ ] Asserts `product.criteria_updated`, `product.appetite_changed` audit events were emitted.
- [ ] HAR captured on failure.

**Technical Notes:**
Page Object pattern shared with EPIC-07-T08 for the AppShell parts.

**Dependencies:** EPIC-08-T02, EPIC-08-T03, EPIC-08-T04, EPIC-08-T05.

**Complexity:** M
