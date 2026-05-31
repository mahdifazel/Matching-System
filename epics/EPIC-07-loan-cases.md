# EPIC-07 — Loan Case Resource Module

**Goal:** Brokers can create, edit, and submit loan cases through a wizard that enforces completeness and the status state machine.

**Depends on:** EPIC-04, EPIC-06.

**Deliverables:**

- `loan_cases` CRUD endpoints with broker org scoping.
- Loan case state machine with audited transitions.
- Document attachment endpoints with virus scan and mime-type whitelist.
- Consent capture endpoint storing IP, user-agent, version.
- Broker Loan Intake Wizard with `DataCompletenessMeter`.
- Broker Loan Dashboard.
- Pipeline + E2E test.

---

## Tasks

### EPIC-07-T01 · Loan case CRUD endpoints

**Description:**
Implement `apps/api/src/modules/loan-cases/` exposing `GET /v1/loan-cases` (broker sees own org, admin sees all, lender access deferred to EPIC-13), `GET /v1/loan-cases/:id`, `POST /v1/loan-cases` (creates in `draft`), `PATCH /v1/loan-cases/:id`, `DELETE /v1/loan-cases/:id` (only if `draft`; otherwise 409). All bodies validated against `LoanCaseSchema` from contracts (EPIC-02). Cursor pagination with filters: `status`, `loanType`, `createdAfter`. Updates only allowed on mutable statuses (`draft`, `matching` for some fields). Every write emits an `audit_event`.

**Acceptance Criteria:**

- [ ] `POST /v1/loan-cases` with valid body creates a row in `draft` and returns 201 with the case body.
- [ ] `PATCH /v1/loan-cases/:id` on a `completed` case returns 409 with `error.code = "CASE_IMMUTABLE_AT_STATUS"`.
- [ ] A broker user from org A receives 404 (not 403) when reading a case from org B — to avoid leaking case existence.
- [ ] List pagination with `status=draft&loanType=bridge` returns only matching rows; coverage on filter combinations is ≥ 90 %.
- [ ] Coverage on the module is ≥ 90 %; 100 % branch coverage on the patch-permission decision.

**Technical Notes:**
404-not-403 for cross-org reads prevents existence enumeration. Patch permissions are codified in `canMutateCaseAtStatus(status, field) → boolean`.

**Dependencies:** EPIC-06-T05.

**Complexity:** M

---

### EPIC-07-T02 · Loan case state machine

**Description:**
Implement `apps/api/src/modules/loan-cases/domain/status-machine.ts`. Allowed transitions: `draft → matching` (on submit), `matching → shared` (when access decisions are computed for at least one lender), `shared → terms_received` (on first lender terms), `terms_received → completed` (only via EPIC-14's completion use-case), any non-terminal → `withdrawn` (broker initiated). Transitions invoke `transitionLoanStatus(current, next, context) → Result`. Each transition has a list of preconditions (e.g. `matching → shared` requires at least one match result row); failures return 409 with structured reason.

**Acceptance Criteria:**

- [ ] `transitionLoanStatus("draft", "matching", { hasRequiredFields: true, hasConsent: true })` returns `matching`.
- [ ] `transitionLoanStatus("draft", "matching", { hasRequiredFields: false })` returns an error with code `MISSING_REQUIRED_FIELDS` and the missing field list.
- [ ] `transitionLoanStatus("draft", "completed")` returns `INVALID_STATUS_TRANSITION`.
- [ ] `transitionLoanStatus("completed", "withdrawn")` returns `INVALID_STATUS_TRANSITION` (terminal).
- [ ] 100 % branch coverage on the state machine; every reject path emits a typed error consumable by EPIC-04's `EligibilityRejectionChip`-style UI.

**Technical Notes:**
The state machine is pure. The route handler is the only place that combines transition + DB write + audit emit in one transaction.

**Dependencies:** EPIC-07-T01.

**Complexity:** S

---

### EPIC-07-T03 · Document attachment endpoints

**Description:**
Implement `POST /v1/loan-cases/:id/documents` (multipart upload, returns presigned URL or direct upload result) and `DELETE /v1/loan-cases/:id/documents/:docId`. Accept mime types: `application/pdf`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (xlsx), `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (docx), `image/png`, `image/jpeg`. Max size 25 MB per file. Each upload triggers an asynchronous virus scan via a stub adapter (`IVirusScanner`); real implementation can be ClamAV or a cloud service. Document rows are linked to `loan_case_documents` with `id`, `caseId`, `type`, `filename`, `mimeType`, `sizeBytes`, `storageKey`, `scanStatus`, `uploadedBy`, `uploadedAt`.

**Acceptance Criteria:**

- [ ] Uploading a 30 MB PDF returns 413 with `error.code = "FILE_TOO_LARGE"`.
- [ ] Uploading a `.exe` returns 415 with `error.code = "UNSUPPORTED_MIME_TYPE"`.
- [ ] Uploading a valid PDF returns 201; row created with `scanStatus = "pending"`; scanner stub fires asynchronously and updates `scanStatus` to `clean` or `infected`.
- [ ] Documents flagged `infected` are not retrievable — `GET` on them returns 410 with `error.code = "DOCUMENT_QUARANTINED"`.
- [ ] Document storage keys are content-addressed (SHA-256 of bytes) — uploading the same file twice produces two rows but one storage object.
- [ ] Storage adapter is `IStorageProvider` (S3-compatible); tests use an in-memory implementation.

**Technical Notes:**
Use streaming upload to avoid loading large files into memory. Mime-type sniffed from content (magic bytes), not just the header — to prevent spoofed extensions.

**Dependencies:** EPIC-07-T01.

**Complexity:** L

---

### EPIC-07-T04 · Consent capture endpoint

**Description:**
Implement `POST /v1/loan-cases/:id/consent` accepting `{ consentTextVersion: string, accepted: true, ip?: string, userAgent?: string }`. Server overrides client-supplied `ip` with the trusted source IP from the request (proxy header if behind reverse proxy, configured via env). Stores in `loan_case_consents` (append-only) with `caseId`, `userId`, `consentTextVersion`, `ip`, `userAgent`, `createdAt`. Submission to matching (T02) requires a consent row whose `consentTextVersion` matches the current published version.

**Acceptance Criteria:**

- [ ] `POST /v1/loan-cases/:id/consent` with `accepted: false` returns 422 with `error.code = "CONSENT_NOT_ACCEPTED"`.
- [ ] Server overrides client-supplied `ip` — verified by sending a fake `ip` in the body and confirming the stored value comes from `request.ip`.
- [ ] Submission to matching with no consent row returns 409 with `error.code = "CONSENT_REQUIRED"`.
- [ ] Submission with consent whose `consentTextVersion` is older than the current version returns 409 with `error.code = "CONSENT_OUT_OF_DATE"`.
- [ ] Consent rows cannot be updated or deleted — verified by direct SQL attempt.

**Technical Notes:**
Reverse-proxy IP source is configured via `TRUSTED_PROXY_IPS` env var. Without that configuration, the raw socket IP is used.

**Dependencies:** EPIC-07-T01.

**Complexity:** S

---

### EPIC-07-T05 · Broker Loan Intake Wizard

**Description:**
Implement `apps/web/src/portals/broker/intake/` as a multi-step React Hook Form + Zod wizard with steps: 1) Loan details, 2) Borrower, 3) Security, 4) Exit strategy, 5) Documents, 6) Consent. Each step uses sub-schemas from `@ledgerarc/contracts`. Step navigation is forward-only without explicit "Save draft" — but every field change triggers a debounced PATCH to the API so the wizard auto-saves. On step submit, the step's data is validated locally and remotely. Submit-to-matching button appears only on step 6 after consent is accepted and overall completeness is ≥ a configurable threshold (default 80 %).

**Acceptance Criteria:**

- [ ] Filling step 1 with a valid amount and tabbing to the next field triggers a debounced PATCH within 1 s (verified with mocked timers).
- [ ] Navigating to step 2 with an invalid step 1 (e.g. negative amount) shows inline errors and blocks navigation.
- [ ] Refreshing the browser mid-wizard reloads the saved state from the API and resumes on the same step.
- [ ] Submit-to-matching button is disabled while completeness < 80 % and shows a tooltip explaining why.
- [ ] Keyboard-only completion possible: every form field reachable by Tab, every step navigable by Enter on the focused button.
- [ ] axe-core test on the wizard returns zero violations across all steps.

**Technical Notes:**
Use `useFormState` from React Hook Form with the resolver bound to the per-step Zod schema. Auto-save uses TanStack Query's mutation debouncing.

**Dependencies:** EPIC-04-T05, EPIC-04-T07, EPIC-07-T01.

**Complexity:** XL

---

### EPIC-07-T06 · DataCompletenessMeter integration

**Description:**
Implement `<DataCompletenessMeter>` in `packages/ui/src/platform/` and integrate it at the top of the broker intake wizard. The meter shows a percent (0–100) of completeness, with breakdowns per category (loan, borrower, security, exit, documents, consent). The percent is computed by a pure function `computeCompleteness(loanCase): { overall, byCategory }` in `packages/domain/src/completeness/` so backend and frontend agree on the number. The meter also lists the top 3 missing fields that would most improve match quality (a hint owned by the eligibility/scoring rules).

**Acceptance Criteria:**

- [ ] `computeCompleteness(emptyDraft)` returns `overall: 0`; `computeCompleteness(fullyFilledFixture)` returns `overall: 100`.
- [ ] The "top 3 missing" list is empty when completeness is 100 and non-empty otherwise.
- [ ] The meter updates within 100 ms of any field change (debounced) — verified with a Storybook performance story.
- [ ] Coverage on `computeCompleteness` is 100 %.
- [ ] Visually, the meter uses status colours: red < 40 %, amber 40–80 %, green ≥ 80 % — encoded via the design tokens.
- [ ] Meter renders an icon (not just colour) at each band so colour-blind users perceive the state.

**Technical Notes:**
Completeness is not the same as eligibility — a 100 %-complete case can still be ineligible for products. The meter purely measures data presence and quality.

**Dependencies:** EPIC-04-T05, EPIC-07-T05.

**Complexity:** M

---

### EPIC-07-T07 · Broker Loan Dashboard

**Description:**
Implement `apps/web/src/portals/broker/dashboard/` showing a pipeline view: cards grouped by status (`draft`, `matching`, `shared`, `terms_received`, `completed`), each card showing case name, loan amount, borrower, days in status, lender response count, priority alerts (e.g. consent missing, stale > 14 days). Filters by date range, loan type, region. Clicking a card opens the case detail (links to wizard for draft, match results for matching+, terms comparison for terms_received).

**Acceptance Criteria:**

- [ ] Dashboard loads in < 1 s for a broker with 200 cases — measured against a seeded fixture.
- [ ] Each pipeline column shows a count; clicking the column header filters the view to that status.
- [ ] Priority alert badge appears on cards with stale > 14 days; clicking the badge surfaces the reason.
- [ ] Empty state shows `<EmptyState>` with a CTA "Create your first loan case".
- [ ] Keyboard navigation: arrow keys move between cards within a column; Enter opens the card.
- [ ] axe-core test passes with zero violations.

**Technical Notes:**
Data fetched in parallel per column via TanStack Query. Polling interval 30 s for the dashboard; manual refresh button always available.

**Dependencies:** EPIC-04-T08, EPIC-07-T01.

**Complexity:** L

---

### EPIC-07-T08 · E2E: broker creates loan, completes wizard, submits to matching

**Description:**
Author a Playwright E2E test driving the full broker happy path: sign in as `broker`, click "New loan case", complete every wizard step with valid data, accept consent, see completeness reach 100 %, click Submit to matching, see the case appear in the `matching` column of the dashboard. Asserts the corresponding loan case row exists in the DB and a `loan.status_changed` audit event was emitted.

**Acceptance Criteria:**

- [ ] Test completes in under 90 s on CI.
- [ ] Test passes 10 consecutive runs locally without flakes.
- [ ] Test exercises both the auto-save path (mid-wizard refresh) and the explicit submit path.
- [ ] Network traffic recorded as HAR on failure.
- [ ] Test creates and tears down a fresh broker org and user — does not depend on prior fixture state.

**Technical Notes:**
Use Playwright `test.step` to label each wizard step so failure reports are readable. Use a Page Object pattern for the wizard to keep selectors centralised.

**Dependencies:** EPIC-07-T05, EPIC-07-T06, EPIC-07-T07.

**Complexity:** M
