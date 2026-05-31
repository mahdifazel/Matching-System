# EPIC-18 — Lender Portal Feature Set

**Goal:** Lenders can manage products, see matches at the access level they are entitled to, and issue terms.

**Depends on:** EPIC-08, EPIC-13, EPIC-16.

**Deliverables:**

- Lender Dashboard with matches + product health.
- Product Criteria Editor wired into AppShell.
- Lender Matched Case View (full).
- Lender Teaser View (anonymised).
- Lender Terms Submission screen.
- Typed API hooks per feature.
- Two E2E tests covering Tier 1 (full) and free tier (teaser).

---

## Tasks

### EPIC-18-T01 · Lender Dashboard

**Description:**
Implement `apps/web/src/portals/lender/dashboard/` showing: (a) matched opportunities (full or teaser per access control, sectioned), (b) product health summary (per product: status, appetite, response SLA, conversion rate over 30/90d), (c) team activity (recent terms issued, accepted, declined). Uses `<DashboardScreen>` from EPIC-16-T03. Charts use Recharts via EPIC-15-T04's chart utilities.

**Acceptance Criteria:**

- [ ] Tier 1+ lender sees a section "Full-access opportunities" with the matched cases.
- [ ] Free-tier lender sees only "Matched demand preview" — the teaser section with `<FreemiumTeaserCard>` per matched case.
- [ ] Product health card per product shows the four metrics with sparklines.
- [ ] Time range filter (30d / 90d) updates product health metrics.
- [ ] Empty state for "no matches yet" shows `<EmptyState>` with a CTA "Adjust product criteria".
- [ ] axe-core test passes.

**Technical Notes:**
The dashboard is the lender's home page. Keep it fast — lazy-load below-the-fold sections.

**Dependencies:** EPIC-16-T01, EPIC-16-T03, EPIC-13-T03.

**Complexity:** L

---

### EPIC-18-T02 · Wire Product Criteria Editor into AppShell

**Description:**
Take the editor from EPIC-08-T04 and version history drawer from EPIC-08-T05 and embed them in `<AppShell variant="lender">`. List page uses `<ListScreen>`; editor uses `<DetailScreen>` with the criteria sections in tabs. Replace the placeholder fetch wrapper with the typed API client from EPIC-16-T05.

**Acceptance Criteria:**

- [ ] `/lender/products` renders the list with the "Products" nav item highlighted.
- [ ] `/lender/products/:id` renders the editor with breadcrumb `Products / <name>`.
- [ ] All EPIC-08-T04 and EPIC-08-T05 ACs continue to hold.
- [ ] No remaining placeholder fetch wrappers in the products feature.
- [ ] axe-core test passes.

**Technical Notes:**
Wiring task only. No behaviour changes.

**Dependencies:** EPIC-08-T04, EPIC-08-T05, EPIC-16-T02, EPIC-16-T03, EPIC-16-T05.

**Complexity:** S

---

### EPIC-18-T03 · Lender Matched Case View (full access)

**Description:**
Implement the screen described in EPIC-13-T04 inside the lender AppShell. Sections: loan summary, borrower, security, exit, documents (download links), broker details, risk flags (from EPIC-15 analytics). Actions: Issue indicative terms, Issue formal terms, Decline (with reason), Request info (opens message thread to broker — same component as EPIC-17-T04). Document downloads use signed URLs from EPIC-07-T03.

**Acceptance Criteria:**

- [ ] Screen displays the full case data returned by the API; absence of any field is rendered as "—" not "undefined".
- [ ] Issue indicative terms button routes to the terms submission flow (T05) pre-selected as indicative.
- [ ] Issue formal terms button routes pre-selected as formal.
- [ ] Decline action opens a Modal with a required reason ≥ 50 chars; on submit calls `POST /v1/lender-decisions` and returns to the dashboard.
- [ ] Document download fetches a signed URL and downloads via blob; never navigates away.
- [ ] axe-core test passes.

**Technical Notes:**
Risk flags are display-only — they are not part of the access decision and do not gate any action.

**Dependencies:** EPIC-13-T04, EPIC-18-T01.

**Complexity:** L

---

### EPIC-18-T04 · Lender Teaser View (anonymised)

**Description:**
Implement the screen described in EPIC-13-T05 inside the lender AppShell. Free-tier and external lenders see this in place of the matched case view. Renders the projected teaser only — banded size, region, sector. Includes lost-opportunity value, upgrade CTA, and a help text "Why am I seeing this?" linking to a documentation page explaining the freemium model.

**Acceptance Criteria:**

- [ ] Screen renders only fields present in `LoanTeaserSchema` — verified by an integration test inspecting the rendered DOM and asserting no sensitive field names appear.
- [ ] Upgrade CTA routes to `/lender/upgrade` (placeholder page outside this EPIC).
- [ ] "Why am I seeing this?" link opens a `<Popover>` with the explanation.
- [ ] axe-core test passes.
- [ ] Playwright test attempts to find PII strings in the page text and confirms none are present.

**Technical Notes:**
Both the API and the UI strip PII. The UI test is the second line of defence; the API test is the first.

**Dependencies:** EPIC-13-T05, EPIC-18-T01.

**Complexity:** M

---

### EPIC-18-T05 · Lender Terms Submission screen

**Description:**
Implement `apps/web/src/portals/lender/case/:id/terms` for issuing indicative or formal terms. Form fields: kind (`indicative` | `formal`), rate (bps), arrangement fee (money), exit fee (money), valuation fee (money), conditions (textarea or list), required documents (multi-select from a fixed list), validity period (days, integer 1–90), notes. Backed by `POST /v1/terms` and `PATCH /v1/terms/:id` (update before broker acceptance). Withdraw action `POST /v1/terms/:id/withdraw` requires a reason.

**Acceptance Criteria:**

- [ ] Form validates against the contracts schema; submitting an invalid form shows inline field errors and disables submit.
- [ ] Issuing terms posts to the API and on success routes to the matched case view with a "Terms issued" toast.
- [ ] Editing terms is allowed only if they have not yet been accepted; otherwise the form is read-only with an explanation.
- [ ] Withdraw action confirms via AlertDialog with a required reason textarea (min 20 chars).
- [ ] axe-core test passes; the form is keyboard-completable.
- [ ] Coverage on the screen and hooks ≥ 85 %.

**Technical Notes:**
The terms schema is shared between frontend and backend via `@ledgerarc/contracts`. Withdrawing terms emits an `analytics.lender_terms_withdrawn` event.

**Dependencies:** EPIC-04-T05, EPIC-04-T07, EPIC-18-T03.

**Complexity:** L

---

### EPIC-18-T06 · Typed API hooks per feature

**Description:**
Author per-feature hooks in `apps/web/src/portals/lender/api/` mirroring the broker structure: `useMatchedOpportunities`, `useProductHealth`, `useLenderProducts`, `useCreateProduct`, `useUpdateCriteria`, `useToggleAppetite`, `useMatchedCase`, `useIssueTerms`, `useUpdateTerms`, `useWithdrawTerms`, `useCaseMessages`, `useSendCaseMessage`.

**Acceptance Criteria:**

- [ ] Every lender-portal endpoint has a hook.
- [ ] Hooks are typed and consume the typed API client.
- [ ] Mutations invalidate appropriate queries on success.
- [ ] No direct `fetch` calls outside `api/`.
- [ ] Coverage on hooks ≥ 80 %.

**Technical Notes:**
Reuses the same patterns as EPIC-17-T05.

**Dependencies:** EPIC-16-T05.

**Complexity:** M

---

### EPIC-18-T07 · E2E: Tier 1 lender (full) and free tier (teaser)

**Description:**
Two Playwright E2E tests covering both access outcomes. (1) Tier 1 lender: sign in, see full matched opportunity, open case detail, view documents, issue formal terms, see status update. (2) Free tier lender: sign in, see matched demand preview only, attempt to navigate to a full case URL, get redirected to teaser, click upgrade CTA.

**Acceptance Criteria:**

- [ ] Both tests complete in under 90 s each on CI.
- [ ] Both pass 10 consecutive runs locally.
- [ ] Free-tier test asserts no sensitive field name appears in any rendered page during the test (via a generic DOM text scan).
- [ ] Tier 1 test asserts the issued terms appear in the broker's terms comparison view (cross-portal assertion via API).
- [ ] HAR captured on failure.

**Technical Notes:**
Use distinct test users per tier to ensure isolation. Free-tier lender's session must not be reusable as Tier 1.

**Dependencies:** EPIC-18-T03, EPIC-18-T04, EPIC-18-T05.

**Complexity:** L
