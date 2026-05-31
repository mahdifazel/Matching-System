# EPIC-17 — Broker Portal Feature Set

**Goal:** Brokers can run the full workflow: intake → submit → review matches → compare terms → communicate.

**Depends on:** EPIC-07, EPIC-12, EPIC-16.

**Deliverables:**

- Broker Loan Intake Wizard wired into AppShell.
- Broker Loan Dashboard wired into AppShell.
- Broker Match Results screen.
- Broker Terms Comparison screen.
- Case Communication screen.
- Typed API hooks per feature.
- E2E covering the full happy path.

---

## Tasks

### EPIC-17-T01 · Wire intake wizard and dashboard into AppShell

**Description:**
Take the wizard from EPIC-07-T05 and dashboard from EPIC-07-T07 and embed them in the `<AppShell variant="broker">` from EPIC-16-T02. The wizard uses `<WizardScreen>`, the dashboard uses `<DashboardScreen>`. Update the broker navigation to highlight the active route. Replace the placeholder fetch wrapper in those screens with the typed API client from EPIC-16-T05.

**Acceptance Criteria:**

- [ ] Visiting `/broker/dashboard` renders the dashboard inside the broker AppShell with the "Dashboard" nav item highlighted.
- [ ] Visiting `/broker/loans/new` renders the wizard inside the broker AppShell with breadcrumb `Dashboard / New loan`.
- [ ] All previous EPIC-07 acceptance criteria still pass with the new shell.
- [ ] No remaining `// TODO(EPIC-16-T05)` markers anywhere in the broker portal.
- [ ] axe-core test passes on both screens.

**Technical Notes:**
This is a wiring task, not a redesign. Behaviour must be preserved exactly.

**Dependencies:** EPIC-07-T05, EPIC-07-T07, EPIC-16-T02, EPIC-16-T03, EPIC-16-T05.

**Complexity:** S

---

### EPIC-17-T02 · Broker Match Results screen

**Description:**
Implement the screen detailed in EPIC-12-T04 inside the broker AppShell. Wires up the typed API client to `GET /v1/loan-cases/:id/match-results`. Shows ranked products with `<ScoreBar>`, lender info, estimated rate, speed indicator, and explanation. Compare drawer for up to 4 products. Toggle for ineligible products. "Request terms" button per row writes via `POST /v1/loan-cases/:id/products/:productId/request-terms` and shows a success toast.

**Acceptance Criteria:**

- [ ] Screen loads ranked products and renders them in rank order.
- [ ] Compare drawer enforces max 4 selections.
- [ ] Request-terms button triggers the API call and on success disables itself, shows "Terms requested" badge, and emits a toast.
- [ ] Failure of request-terms shows the API error message in a toast and re-enables the button.
- [ ] All EPIC-12-T04 ACs apply.
- [ ] Coverage on the feature ≥ 85 %.

**Technical Notes:**
Re-uses the `<ScoreBar>` from EPIC-16. Scores come from the API; no client-side computation.

**Dependencies:** EPIC-12-T04, EPIC-17-T01.

**Complexity:** L

---

### EPIC-17-T03 · Broker Terms Comparison screen

**Description:**
Implement `apps/web/src/portals/broker/terms-comparison/` displaying side-by-side comparison of lender offers (terms received). Columns per offer: lender, gross loan amount, net loan amount (after fees), rate, fees breakdown (arrangement, exit, valuation), conditions (list), speed to drawdown, procurement fee, lender notes. Actions per offer: shortlist (visual highlight), accept (proceeds to acceptance flow), request amendment (opens modal to send a message).

**Acceptance Criteria:**

- [ ] Screen renders up to 8 offers in a horizontally-scrollable comparison view; 9th offer prompts a "show only top 8" notice.
- [ ] Shortlist action toggles a visual highlight and updates a "shortlisted: N" counter in the header.
- [ ] Accept action opens an AlertDialog requiring confirmation; on confirm calls the API and routes to a post-acceptance screen.
- [ ] Request amendment opens a Modal with a required free-text field (min 20 chars) and on submit calls `POST /v1/case-messages` (EPIC-17-T04).
- [ ] Sortable by rate, total fees, speed via column header click.
- [ ] axe-core test passes; horizontal scroll region is keyboard-accessible.

**Technical Notes:**
The comparison view uses CSS grid with horizontal scroll for the offers; the row labels are sticky on the left.

**Dependencies:** EPIC-04-T07, EPIC-17-T01.

**Complexity:** L

---

### EPIC-17-T04 · Case Communication screen

**Description:**
Implement `apps/web/src/portals/broker/case/:id/messages` (and the corresponding lender route in EPIC-18) as a message thread tied to a loan case. Messages have types: `question`, `document_request`, `status_update`, `free_text`. The broker sends and receives messages; document requests show inline upload UI for the broker to respond. Backed by API: `GET /v1/case-messages?caseId=...`, `POST /v1/case-messages`, `PATCH /v1/case-messages/:id/respond`.

**Acceptance Criteria:**

- [ ] Thread renders newest at bottom with auto-scroll on new messages.
- [ ] Sending a message via Enter (or Cmd/Ctrl+Enter) posts it via API and appends optimistically.
- [ ] Document request messages render an upload affordance; uploading attaches the doc to the case via EPIC-07-T03.
- [ ] Unread count badge on the broker's dashboard pipeline cards (EPIC-07-T07) shows the count of unread messages per case.
- [ ] Real-time updates via Server-Sent Events or polling (10 s) — choice in ADR `docs/adr/0002-case-messaging-transport.md`.
- [ ] axe-core test passes.

**Technical Notes:**
Real-time is "nice to have" — start with 10 s polling and document the upgrade path to SSE.

**Dependencies:** EPIC-07-T03, EPIC-17-T01.

**Complexity:** L

---

### EPIC-17-T05 · Typed API hooks per feature

**Description:**
Author per-feature TanStack Query hooks in `apps/web/src/portals/broker/api/`. One hook per endpoint: `useLoanCases`, `useLoanCase`, `useCreateLoanCase`, `useMatchResults`, `useRequestTerms`, `useTermsForCase`, `useShortlistTerms`, `useAcceptTerms`, `useCaseMessages`, `useSendCaseMessage`. Each is a thin wrapper around the typed API client (EPIC-16-T05) with query keys, stale times, and invalidation rules declared.

**Acceptance Criteria:**

- [ ] Every endpoint used by the broker portal has a hook in this directory.
- [ ] Hooks are typed against contracts schemas — passing an invalid argument is a compile error.
- [ ] Query keys are derived deterministically (e.g. `["loan-case", caseId]`) so invalidation across hooks works.
- [ ] Mutations invalidate the appropriate queries on success — verified by tests.
- [ ] No `useEffect` + `fetch` patterns in the broker portal — ESLint rule banning direct `fetch` calls outside `api/`.

**Technical Notes:**
Centralising in hooks lets you change the underlying transport (e.g. React Server Components) without touching feature screens.

**Dependencies:** EPIC-16-T05.

**Complexity:** M

---

### EPIC-17-T06 · Broker portal E2E happy path

**Description:**
Playwright E2E: sign in as `broker`, create a loan, complete the wizard, submit to matching, navigate to match results (after backend pipeline runs — test polls until results appear), select 2 products and request terms, navigate to terms comparison once terms arrive (seeded test data), shortlist a term sheet, accept it.

**Acceptance Criteria:**

- [ ] Test completes in under 3 minutes on CI.
- [ ] Passes 10 consecutive runs locally without flakes.
- [ ] HAR captured on failure.
- [ ] Asserts the case transitions through statuses `draft → matching → shared → terms_received → completed-precursor` correctly.
- [ ] Asserts every expected audit event was emitted (queries the audit API).

**Technical Notes:**
The "terms received" step requires seeded test data because issuing terms is a lender action (EPIC-18). Seed the terms via a test-only API or a DB fixture step.

**Dependencies:** EPIC-17-T02, EPIC-17-T03, EPIC-17-T04, EPIC-17-T05.

**Complexity:** L
