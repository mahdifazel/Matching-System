# EPIC-16 — Frontend Platform Components & App Shell

**Goal:** The LedgerArc-specific composite components and per-portal app shells that every feature EPIC plugs into.

**Depends on:** EPIC-04.

**Deliverables:**

- Platform composite components (LoanStatusBadge, SubscriptionTierBadge, ScoreBar, FreemiumTeaserCard, DataCompletenessMeter, CommissionLedgerRow, EligibilityRejectionChip).
- AppShell with broker/lender/admin variants.
- Screen templates (List, Detail, Wizard, Dashboard).
- Router with authenticated route guards.
- TanStack Query provider and typed API client.
- Accessibility CI gate.

---

## Tasks

### EPIC-16-T01 · Platform composite components

**Description:**
Implement the seven platform composites in `packages/ui/src/platform/`, each composing primitives from EPIC-04. `LoanStatusBadge` (icon + plain-English status + tooltip glossary), `SubscriptionTierBadge` (tier label with neutral styling, no commercial signalling), `ScoreBar` (horizontal bar with the score as a percentage and a mandatory plain-English explanation text below), `FreemiumTeaserCard` (banded data display + upgrade CTA), `DataCompletenessMeter` (already drafted in EPIC-07-T06, formalised here), `CommissionLedgerRow` (table row composition for ledger entries), `EligibilityRejectionChip` (structured rejection display).

**Acceptance Criteria:**

- [ ] Each composite has props strictly typed against contracts schemas (e.g. `LoanStatusBadge` takes `status: LoanStatus`).
- [ ] `ScoreBar` requires an `explanation` prop — omitting it is a TypeScript error.
- [ ] `LoanStatusBadge` shows icon + text + status colour — never colour alone (verified by a test removing the icon and asserting an a11y violation).
- [ ] `EligibilityRejectionChip` displays the rejection's `code`, dimension, and message; clicking opens a popover with `expected` vs `actual`.
- [ ] All seven composites have stories, axe-passing tests, and Storybook documentation.
- [ ] Coverage on `packages/ui/src/platform/` ≥ 90 %.

**Technical Notes:**
Composites must not introduce new design decisions — they compose primitives and tokens. If a composite needs a colour or spacing not in the tokens, add it to the tokens first.

**Dependencies:** EPIC-04-T05, EPIC-04-T06, EPIC-04-T07, EPIC-04-T08.

**Complexity:** L

---

### EPIC-16-T02 · AppShell with portal variants

**Description:**
Implement `<AppShell>` in `packages/ui/src/layouts/`. Variants: `broker`, `lender`, `admin` — each provides its own TopNav (logo, search, notifications, user menu) and Sidebar (portal-specific nav items). Shared: page header, breadcrumb slot, main content area, sticky footer. The shell is responsive: collapses sidebar to a sheet on mobile via the `Drawer` primitive.

**Acceptance Criteria:**

- [ ] `<AppShell variant="broker">` renders the broker nav (Dashboard, Loans, Match Results, Messages).
- [ ] `<AppShell variant="lender">` renders the lender nav (Dashboard, Products, Cases, Terms).
- [ ] `<AppShell variant="admin">` renders the admin nav (Sources, Scoring, Commission, Audit, Analytics).
- [ ] On viewport < 768 px, the sidebar becomes a Drawer toggled by a hamburger button — verified by Playwright at narrow viewport.
- [ ] Skip-to-main-content link visible on keyboard focus and targeted at `<main>` — verified by a11y test.
- [ ] axe-core test passes on each variant.

**Technical Notes:**
Variant-specific nav items come from a constant per portal (no runtime configuration). Adding a route requires adding a nav item there.

**Dependencies:** EPIC-04-T07.

**Complexity:** L

---

### EPIC-16-T03 · Screen templates (List, Detail, Wizard, Dashboard)

**Description:**
Implement four screen templates in `packages/ui/src/layouts/`: `<ListScreen>` (header with title, filters, action button, body slot for table/list), `<DetailScreen>` (header with breadcrumb, title, status, action buttons, tabs slot, body slot), `<WizardScreen>` (top progress bar, step indicator, body slot, footer with back/next/submit), `<DashboardScreen>` (header with title and time-range filter, grid body slot for cards). Each template owns spacing and structural consistency; consumers fill slots.

**Acceptance Criteria:**

- [ ] Each template renders without errors when all slots are filled.
- [ ] `<WizardScreen>` progress bar updates as `currentStep` prop changes and announces step changes to screen readers via aria-live.
- [ ] `<DetailScreen>` tabs slot is keyboard-navigable per `Tabs` primitive.
- [ ] `<ListScreen>` filter slot is hidden on mobile by default with a "Filters" button revealing them as a sheet.
- [ ] Each template has a story showing it filled with placeholder content.
- [ ] axe-core test passes for each template.

**Technical Notes:**
Templates avoid prescribing the body content; they prescribe structure. Consumers use the primitives to fill slots.

**Dependencies:** EPIC-04-T07, EPIC-16-T02.

**Complexity:** M

---

### EPIC-16-T04 · Router with authenticated route guards

**Description:**
Configure `apps/web/src/router.tsx` using TanStack Router (or React Router 7) with type-safe routes. Per portal, code-split route bundles. Authenticated route guards check `auth.user` and `auth.user.roles` from a React context populated by the OIDC provider client. Unauthorised access redirects to the role's home (broker → `/broker`, lender → `/lender`, admin → `/admin`) or to `/login` if not authenticated.

**Acceptance Criteria:**

- [ ] Visiting `/admin/sources` while signed in as a `broker` redirects to `/broker/dashboard`.
- [ ] Visiting `/lender/dashboard` while not signed in redirects to `/login` and preserves the original URL as a `redirectTo` query param.
- [ ] Each portal route bundle is loaded lazily — verified by inspecting the network panel during navigation.
- [ ] Initial bundle for `apps/web` (excluding portal bundles) is < 250 KB gzipped.
- [ ] Route definitions are typed so `navigate("/loans/:id", { id: case.id })` is checked at compile time.

**Technical Notes:**
TanStack Router gives you typed route params for free. If using React Router 7, generate route types via the `@tanstack/router-vite-plugin` analogue.

**Dependencies:** EPIC-05-T01, EPIC-16-T02.

**Complexity:** M

---

### EPIC-16-T05 · TanStack Query provider and typed API client

**Description:**
Implement `apps/web/src/api/client.ts` generating typed fetch functions from the contracts package — one function per endpoint, each typed by the endpoint's request and response schemas. Use a code generator (`openapi-typescript` from a generated OpenAPI spec, or hand-rolled if the surface is small). Wire `<QueryClientProvider>` at the root with: 5 min stale time default, no automatic retries on mutations, retry-on-mount disabled. Mutations route errors to the toast system.

**Acceptance Criteria:**

- [ ] Calling `api.listLoanCases({ status: "draft" })` returns a typed `LoanCase[]`; passing an unknown filter is a TypeScript error.
- [ ] Mutations show a toast on error with the API's `error.message`.
- [ ] Network errors during a query render the consumer's error UI (an Error Boundary slot) — verified by mocking `fetch` to throw.
- [ ] Hitting an endpoint requiring auth without a token renders the login redirect from T04 within 500 ms.
- [ ] The generated client has zero runtime cost beyond `fetch` + Zod validation of the response.

**Technical Notes:**
Validate API responses against contracts schemas at runtime in development; strip the validation in production for performance.

**Dependencies:** EPIC-02-T09, EPIC-16-T04.

**Complexity:** L

---

### EPIC-16-T06 · Accessibility CI gate

**Description:**
Wire `@axe-core/react` into all three portal shells' default stories and into the typed API client's loading/error states. Add a `pnpm test:a11y` script that runs Storybook stories headlessly via `@storybook/test-runner` with the a11y addon and asserts zero violations. CI fails on any violation.

**Acceptance Criteria:**

- [ ] `pnpm test:a11y` runs in CI on every PR.
- [ ] Introducing a focus trap escape in any shell variant fails the gate with a clear message.
- [ ] All three AppShell variants pass the gate.
- [ ] All four screen templates pass the gate.
- [ ] All seven platform composites pass the gate.

**Technical Notes:**
Axe catches roughly half of real issues. Manual a11y review by the design-system owner is still required for new screens.

**Dependencies:** EPIC-04-T09, EPIC-16-T01, EPIC-16-T02, EPIC-16-T03.

**Complexity:** S
