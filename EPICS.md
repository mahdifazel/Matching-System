# EPICS — LedgerArc Hybrid Loan Matching Platform

This document lists every EPIC required to take LedgerArc from an empty repository to a production-ready hybrid loan matching platform serving brokers, lenders, and platform administrators.

EPICs are ordered by dependency. An EPIC cannot start until every EPIC it depends on has shipped its full **Deliverables** list. Each deliverable below is a concrete, testable artefact — something a reviewer can point to and confirm exists.

**Definition of Done (applies to every EPIC):**

- All deliverables exist and are merged to `main`.
- Coverage thresholds met per Section 3 of `CLAUDE.md`.
- `/review`, `/simplify`, `/security-review` all pass with zero critical issues.
- All relevant LedgerArc skills (in `.claude/skills/`) were loaded before implementation began.
- The EPIC's deliverables are exercised end-to-end in at least one integration or E2E test.

---

## Progress

| EPIC                                                         | Status         | Tasks done | Notes                                                                                                                                                                  |
| ------------------------------------------------------------ | -------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EPIC-01 Monorepo Scaffolding & Tooling                       | 🚧 In progress | 7 / 8      | T01–T07 shipped (workspace · tsconfig · ESLint+Prettier · Vitest+coverage · husky+commitlint · GitHub Actions CI · repo metadata). T08 (smoke tests) is the last task. |
| EPIC-02 Shared Canonical Contracts                           | ⏳ Not started | 0 / 9      | Blocked on EPIC-01-T08                                                                                                                                                 |
| EPIC-03 Backend Architecture, Database, and Composition Root | ⏳ Not started | 0 / 9      |                                                                                                                                                                        |
| EPIC-04 Frontend Design Tokens & Primitive Components        | ⏳ Not started | 0 / 9      | Owns Tailwind v4 install + the two prettier/eslint tailwind plugins deferred by T03                                                                                    |
| EPIC-05 → EPIC-21                                            | ⏳ Not started | 0          | See individual EPIC files in `epics/`                                                                                                                                  |

Updated: 2026-06-02.

---

## EPIC-01 — Monorepo Scaffolding & Tooling

**Goal:** Stand up the empty monorepo so that every subsequent EPIC has a consistent place to put backend code, frontend code, shared contracts, and shared UI.

**Depends on:** none.

**Deliverables:**

- `pnpm` workspace at the repo root with packages: `apps/api`, `apps/web`, `packages/contracts`, `packages/domain`, `packages/ui`.
- Root `tsconfig.base.json` and per-package `tsconfig.json` extending it, with strict mode, `noUncheckedIndexedAccess`, and project references wired so cross-package imports type-check.
- ESLint flat config at the root with `typescript-eslint`, `eslint-plugin-import`, `eslint-plugin-jsx-a11y`, `eslint-plugin-react-hooks`, and Prettier integration — `pnpm lint` runs across all packages.
- Prettier config at the root — `pnpm format` rewrites all packages.
- Vitest configured per package (`apps/api`, `apps/web`, `packages/domain`, `packages/ui`) — `pnpm test` runs all suites; coverage reporter wired with thresholds matching CLAUDE.md Section 3.
- `husky` + `lint-staged` pre-commit hook running `eslint --fix` + `prettier --write` + `pnpm test --changed` on staged files.
- GitHub Actions workflow `.github/workflows/ci.yml` running install, lint, type-check, test, and coverage on every PR; PR cannot merge if any step fails.
- Root `package.json` scripts: `dev`, `build`, `lint`, `test`, `test:coverage`, `typecheck`, `format`.
- `.gitignore`, `.editorconfig`, `.nvmrc` (Node LTS pinned), and `README.md` with one-command bootstrap (`pnpm install && pnpm dev`).
- A trivial smoke test in every package (`apps/api`, `apps/web`, `packages/contracts`, `packages/domain`, `packages/ui`) that imports from itself and asserts truth — proves the whole graph compiles and runs.

---

## EPIC-02 — Shared Canonical Contracts (`packages/contracts`)

**Goal:** Publish the Zod schemas that define every domain object once, so backend and frontend can never disagree about what a loan case, a lender product, or a status looks like.

**Depends on:** EPIC-01.

**Deliverables:**

- `LoanCaseSchema` Zod object covering: loan details (amount in integer minor units, currency, term months, purpose, loan type), borrower (entity type, country of incorporation, credit history flags), security (asset type, valuation in minor units, LTV), exit strategy, documents (typed enum + presence flags), consent record (timestamp + version).
- `LenderProductSchema` Zod object covering: product identity, lender org reference, criteria (loan size band, term band, LTV cap, loan types accepted, regions, borrower types, exclusions), pricing (rate range, fees), versioned criteria pointer.
- `LoanStatus` enum: `draft`, `matching`, `shared`, `terms_received`, `completed`, `withdrawn` — exported as both Zod enum and TypeScript union.
- `SubscriptionTier` enum: `free`, `tier_1`, `tier_2`, `tier_3`, `external`.
- `CommissionRate` constants module exporting `PAID_RATE_BPS = 15` and `EXTERNAL_RATE_BPS = 25` (basis points, integer).
- `MatchResultSchema` Zod object: product ref, eligibility outcome (pass/fail + structured rejection reasons), score components (base, lender quality, broker quality, commercial), final score, rank, explanation strings.
- `CommissionLedgerEntrySchema` Zod object: loan case ref, lender ref, gross loan minor units, rate bps, commission minor units, status (`pending`, `invoiced`, `paid`, `disputed`), completion evidence ref, created_at (immutable), algorithm version.
- `AuditEventSchema` Zod object: event id, event type, actor, subject, algorithm_version, structured reason payload, created_at — append-only by contract.
- `AccessDecisionSchema` Zod object: subject (lender, case), outcome (`full`, `teaser`, `denied`), reason code, commercial route, decided_at.
- Every schema exported from `packages/contracts/src/index.ts` with `type X = z.infer<typeof XSchema>` aliases.
- Unit tests in `packages/contracts/test/` covering each schema's accept and reject cases — 100 % branch coverage on every refinement and superRefine.
- README in `packages/contracts/` documenting the rule: schemas may only be added or extended in backwards-compatible ways; breaking changes require a major version bump and a migration note.

---

## EPIC-03 — Backend Architecture, Database, and Composition Root

**Goal:** Lay down the modular monolith, the PostgreSQL schema, and the dependency-injection root so that every backend EPIC after this one drops modules into a known structure.

**Depends on:** EPIC-01, EPIC-02.

**Deliverables:**

- `apps/api/src/` folder structure following hexagonal layering: `modules/<name>/{domain,application,infrastructure,interface}`, `composition/` (root wiring), `framework/` (HTTP adapter), `shared/` (cross-cutting utilities).
- Fastify HTTP server bootstrapped in `apps/api/src/framework/server.ts` with: structured JSON logging (`pino`), request id middleware, correlation id propagation, error envelope handler.
- Prisma schema (`apps/api/prisma/schema.prisma`) containing tables: `organisations`, `users`, `user_roles`, `loan_cases`, `loan_case_documents`, `loan_case_consents`, `lender_products`, `lender_product_criteria_versions`, `match_runs`, `match_results`, `commission_ledger`, `audit_events`, `analytics_events`, `algorithm_versions`, `scoring_weight_versions`, `eligibility_rule_versions`, `ingestion_imports`, `ingestion_errors`.
- All monetary columns stored as `BigInt` (minor units). All `criteria` and `score_components` columns stored as `jsonb`. Every table has `id (uuid)`, `created_at`, `updated_at`. Append-only tables (`commission_ledger`, `audit_events`) have no `updated_at` and a DB-level rule preventing `UPDATE`/`DELETE`.
- Initial migration (`0001_init`) applied via `prisma migrate` against a Dockerised Postgres started by `pnpm db:up`.
- Repository base in `apps/api/src/shared/repository/` providing the repository pattern, transaction scoping via `AsyncLocalStorage`, and a `withinTransaction(fn)` helper that auto-rolls-back on throw.
- Composition root `apps/api/src/composition/container.ts` registering every module's repositories, use-cases, and services as singletons or per-request scoped instances. No service constructs its own dependencies.
- `apps/api/src/framework/error-envelope.ts` translating thrown `DomainError`, `NotFoundError`, `ConflictError`, `ValidationError`, `UnauthorizedError`, `ForbiddenError` into the canonical `{ error: { code, message, details } }` shape with correct HTTP status.
- Integration test harness using Testcontainers (real Postgres) that spins up the schema, seeds fixtures, and tears down between tests — referenced by every subsequent backend EPIC.
- `/healthz` and `/readyz` endpoints returning 200 when DB is reachable and migrations are at head; 503 otherwise.

---

## EPIC-04 — Frontend Design Tokens & Primitive Components

**Goal:** Ship the LedgerArc design system foundation — tokens and every primitive component — so that every UI EPIC composes from the same parts.

**Depends on:** EPIC-01.

**Deliverables:**

- `packages/ui/src/tokens/` exporting CSS custom properties for colour, typography, spacing, radius, shadow, motion — wired into Tailwind v4 via `@theme` directive.
- Light theme and dark theme variants (dark theme used only by Admin Analytics Dashboard per design system).
- `tailwind.config` (or v4 `@theme`) referencing tokens — no raw hex, no raw pixel values usable in component code.
- Vite + React + React Compiler set up in `packages/ui` and `apps/web` per `frontend-style-and-tooling`.
- Storybook running in `packages/ui` with one story per component documenting variants, states, and tokens used.
- Primitives implemented, each with: typed props, full states (default, hover, focus, active, disabled, error, loading), accessibility checks, story, and tests — `Button`, `Input` (text/number/money), `Textarea`, `Select`, `Combobox` (searchable + async + multi), `Checkbox`, `CheckboxGroup`, `RadioGroup`, `Toggle`, `Tabs`, `Card`, `Badge`, `Chip`, `Avatar`, `Tooltip`, `Popover`, `Modal`, `AlertDialog`, `Drawer`, `Toast`, `Table` (sort/filter/pagination), `Pagination`, `Skeleton`, `EmptyState`, `Breadcrumb`.
- Each primitive has a Vitest + React Testing Library suite asserting: keyboard navigation, focus management, ARIA roles/attributes, all states render, all variants render — coverage ≥ 90 %.
- `@axe-core/react` automated accessibility test passing on every primitive's default story.
- README in `packages/ui/` linking each primitive to its skill file and stating the rule: components never hardcode tokens.

---

## EPIC-05 — Authentication, Authorisation, and API Security Baseline

**Goal:** Make every API call authenticated and authorised, and make every secret externalised, before any business endpoint exists.

**Depends on:** EPIC-03.

**Deliverables:**

- Identity provider integration (OIDC via Auth0 or self-hosted Keycloak — choice documented in ADR) issuing access tokens with claims: `sub`, `org_id`, `roles[]`, `subscription_tier`.
- Fastify JWT verification plugin validating token signature, expiry, audience, issuer; rejecting unauthenticated requests on every route except `/healthz`, `/readyz`, and `/v1/public/*`.
- Role model with roles: `broker`, `lender_user`, `lender_admin`, `platform_admin`, `auditor`. Encoded in DB table `user_roles`.
- Policy-based authorisation middleware: each route declares required role(s) and a resource-policy callback (e.g. `canViewLoanCase(user, caseId)`); 403 otherwise.
- Rate limiting per route group using `@fastify/rate-limit`: write endpoints capped, public ingestion endpoints stricter.
- Request validation middleware that runs every request body and query through its declared Zod schema and returns the canonical error envelope on failure.
- Idempotency-key middleware for all write endpoints — duplicate key within 24 h returns the original response instead of re-executing.
- Secrets loaded from environment via `apps/api/src/shared/config/env.ts` validated by a Zod schema at boot — process refuses to start if any required env var is missing.
- `.env.example` documenting every required variable; no `.env` committed.
- Audit hook firing an `audit_event` for every successful login, role change, and permission denial.
- Integration tests covering: anonymous request rejected, invalid token rejected, valid token wrong role rejected, valid token correct role accepted, idempotency replay returns original response, rate-limit triggers 429.

---

## EPIC-06 — Organisations, Users, and Roles Resource Module

**Goal:** Manage broker firms, lender firms, platform staff, and the users inside them with verification, status, and role assignment.

**Depends on:** EPIC-05.

**Deliverables:**

- `organisations` module exposing CRUD endpoints under `/v1/organisations`: list (with cursor pagination), get by id, create, update, suspend, reinstate.
- Organisation fields: name, type (`broker` | `lender` | `platform`), verification status (`pending` | `verified` | `rejected`), channel (`api` | `portal` | `csv` | `public_form` | `connector`), subscription tier, commercial route, agreement reference id, status.
- `users` module exposing CRUD under `/v1/users` scoped to caller's org unless caller is `platform_admin`.
- Role assignment endpoint `POST /v1/users/:id/roles` and revocation `DELETE /v1/users/:id/roles/:role` — both write audit events.
- State machine for organisation status: `pending → verified → suspended → reinstated`; illegal transitions rejected with `ConflictError`.
- Repository implementations and integration tests against real Postgres covering each endpoint's happy path, validation failure, and authorisation failure.
- Admin Source Management screen (`apps/web/src/portals/admin/sources/`) listing all orgs, filterable by type/status/channel/tier, with detail drawer for verification, agreement upload, and tier assignment — composed from EPIC-04 primitives.
- E2E test (Playwright) covering: platform admin verifies a pending broker org, assigns tier, suspends an org.

---

## EPIC-07 — Loan Case Resource Module

**Goal:** Brokers can create, edit, and submit loan cases through a wizard that enforces completeness and the status state machine.

**Depends on:** EPIC-04, EPIC-06.

**Deliverables:**

- `loan_cases` module exposing endpoints under `/v1/loan-cases`: list (broker sees own org, admin sees all), get, create (draft), update, submit-to-matching, withdraw.
- Loan case state machine: `draft → matching → shared → terms_received → completed`; `withdrawn` reachable from any non-terminal state. Transitions validated server-side; illegal transitions return 409.
- Document attachment endpoints `POST /v1/loan-cases/:id/documents` with virus scan stub, mime-type whitelist (`pdf`, `xlsx`, `docx`, `png`, `jpg`), size cap.
- Consent capture endpoint `POST /v1/loan-cases/:id/consent` storing IP, user-agent, timestamp, consent-text version.
- Repository pattern, transactions for multi-table writes, every write emits an `audit_event`.
- Broker Loan Intake Wizard (`apps/web/src/portals/broker/intake/`) implementing steps: loan details, borrower, security, exit, documents, consent — each step uses the React Hook Form + Zod pattern with the schema imported from `packages/contracts`.
- `DataCompletenessMeter` component plugged into the wizard, recalculating completeness on every field change.
- Broker Loan Dashboard (`apps/web/src/portals/broker/dashboard/`) with pipeline cards by status, filters, priority alerts, lender response counts.
- Coverage: state machine transition function at 100 % branch coverage; wizard form validation tested with React Testing Library; one Playwright E2E covering "broker creates loan, completes wizard, submits to matching".

---

## EPIC-08 — Lender Product & Criteria Resource Module

**Goal:** Lenders can publish products with versioned criteria and toggle appetite, so the matching engines have something to match against.

**Depends on:** EPIC-04, EPIC-06.

**Deliverables:**

- `lender_products` module exposing endpoints under `/v1/lender-products`: list (scoped by org unless admin), get, create, update (creates new criteria version), archive, set-appetite.
- Criteria stored in `lender_product_criteria_versions` — every edit appends a new row; matching always reads the version active at the time of the match run.
- Appetite toggle endpoint `POST /v1/lender-products/:id/appetite` storing `on` / `off` with reason and audit event.
- Product status state machine: `draft → active → paused → archived`; transitions validated.
- Repository, transactions, audit events on every write.
- Lender Product Criteria Editor (`apps/web/src/portals/lender/products/`) using React Hook Form + Zod with the canonical product schema, showing validation warnings inline, status badge, appetite toggle, version history drawer.
- 100 % branch coverage on the criteria-version write path (must produce exactly one new version row per update); E2E covering "lender creates product, edits criteria, toggles appetite off".

---

## EPIC-09 — Ingestion Gateway & Data Normalisation

**Goal:** Accept loan and product data from API, portal, CSV/Excel, public web forms, and proprietary connectors, and normalise everything into the canonical schemas before it touches downstream engines.

**Depends on:** EPIC-07, EPIC-08.

**Deliverables:**

- Channel adapters under `apps/api/src/modules/ingestion/adapters/`: `api`, `portal`, `csv`, `excel`, `public_form`, `connector` — each exposes `parse(payload) → CanonicalIntake` with channel-specific quirks isolated.
- Mapping template store: `ingestion_mapping_templates` table holding per-source column-mapping JSON; templates are versioned.
- CSV/Excel import endpoint `POST /v1/ingestion/imports` accepting multipart upload, returning an `import_id`. Asynchronous processor validates each row against `packages/contracts`, writes accepted rows to canonical tables, writes rejections to `ingestion_errors` with row number and structured reason.
- Duplicate detection: hash-based fingerprint on (source, external_id, payload_hash) prevents re-import of unchanged rows; differing payload creates a new revision.
- Public web form adapter under `/v1/public/intake` rate-limited and CAPTCHA-gated, mapping to a `draft` loan case awaiting broker claim.
- Connector adapter contract `IConnector` with mock implementation used in tests; real connectors plug in behind it.
- Import results report endpoint `GET /v1/ingestion/imports/:id` returning total rows, accepted, rejected, errors per row.
- Integration tests covering: valid CSV imports, invalid CSV produces structured errors, duplicate detection skips unchanged rows, mapping template applied correctly, public form CAPTCHA failure rejected.

---

## EPIC-10 — Eligibility Engine (Layer 1)

**Goal:** A pure function that decides whether a lender product is even possible for a given loan case, producing structured rejection reasons when it is not.

**Depends on:** EPIC-02, EPIC-07, EPIC-08.

**Deliverables:**

- `packages/domain/src/eligibility/` containing a pure function `evaluateEligibility(loanCase, productWithCriteriaVersion, rules) → EligibilityResult` with no I/O.
- Hard eligibility rules implemented as composable predicates: loan size in range, term in range, LTV ≤ cap, loan type accepted, region accepted, borrower type accepted, exclusions not triggered, product status active, appetite on.
- `EligibilityResult` shape: `{ pass: boolean, reasons: EligibilityRejection[] }` where each rejection is `{ code, dimension, expected, actual, message }` — codes are an enum used by the UI's `EligibilityRejectionChip`.
- Rule version registry `eligibility_rule_versions` table — the eligibility function takes a rule-version id and loads the predicate set deterministically.
- 100 % branch coverage on every predicate plus combinatorial tests using `fast-check` property-based testing for boundary conditions.
- Snapshot tests asserting rejection messages are stable, plain-English, and reviewer-approved.
- Performance test: evaluating one loan against 1 000 products completes in < 50 ms on the CI runner.
- Application service `EligibilityService.runForLoanCase(caseId)` that loads candidates, evaluates each, persists results to `match_results` with `eligibility_pass` and `rejection_reasons` JSON, and emits an audit event per run.

---

## EPIC-11 — Scoring Engine (Layers 2–4)

**Goal:** For every eligible product, compute base suitability, lender quality, broker/source quality, and commercial weighting as pure, versioned, weight-driven scores with structured explanations.

**Depends on:** EPIC-10.

**Deliverables:**

- `packages/domain/src/scoring/` with four pure functions: `baseSuitability(loanCase, product)`, `lenderQuality(lenderStats)`, `brokerQuality(brokerStats)`, `commercialWeight(subscriptionTier, route)` — each returns `{ score: number, components: ScoreComponent[] }`.
- Weight registry table `scoring_weight_versions` — every score function takes a weight-version id and loads weights deterministically; weights are JSON `{ dimension → weight (0..1) }` summing to 1 within a layer.
- `ScoreComponent` shape: `{ dimension, raw, weight, weighted, explanation }`.
- Lender quality inputs: response rate, terms-issued rate, completion rate, average time-to-terms — recomputed nightly from `analytics_events` and cached on the lender org.
- Broker quality inputs: data completeness average, completion rate, dispute rate — recomputed nightly and cached on the broker org.
- 100 % branch coverage on every scoring function; property-based tests assert score ∈ [0, 1] for all weight versions; deterministic given same inputs and weight version.
- Snapshot tests on explanation strings.
- Application service `ScoringService.runForMatchRun(matchRunId)` reading eligible results from EPIC-10, computing layered scores, persisting to `match_results.score_components` (jsonb) with `algorithm_version` and `weight_version` references.

---

## EPIC-12 — Ranking Engine

**Goal:** Combine all score layers into a final ordered list of products with a human-readable explanation per row, for both broker and lender consumption.

**Depends on:** EPIC-11.

**Deliverables:**

- `packages/domain/src/ranking/` exposing `rankResults(scoredResults, finalWeights) → RankedResult[]` — pure, deterministic, returns stable order on ties (deterministic tiebreak by product id).
- Final score formula documented in the file's header comment with weight version reference.
- `RankedResult` shape: `{ productId, rank, finalScore, scoreBreakdown, explanationForBroker, explanationForLender }` — two explanations because audience differs.
- Application service `RankingService.runForMatchRun(matchRunId)` persisting final rank to `match_results.rank` and `match_results.final_score` within one transaction.
- Match orchestration use-case `RunMatchUseCase` that runs eligibility → scoring → ranking in sequence, emitting one `match_run` row and one summary audit event referencing `algorithm_version`.
- Broker Match Results screen (`apps/web/src/portals/broker/match-results/`) using EPIC-04 primitives, `ScoreBar`, `EligibilityRejectionChip`, product comparison drawer, request-terms button — score values come from the API, never recomputed in the browser.
- 100 % branch coverage on the ranking function; integration test running the full pipeline end-to-end against Testcontainers Postgres with a seeded fixture.

---

## EPIC-13 — Access Control Engine

**Goal:** Decide what each lender sees for each loan case — full case, anonymised teaser, or denied — based on role, organisation, commercial route, and subscription tier; produce safe teaser projections.

**Depends on:** EPIC-06, EPIC-07, EPIC-12.

**Deliverables:**

- `packages/domain/src/access/` exposing `evaluateAccess(lenderUser, lenderOrg, loanCase, matchResult) → AccessDecision` — pure function returning `{ outcome: 'full' | 'teaser' | 'denied', reason, route }`.
- Teaser projection function `projectTeaser(loanCase) → LoanTeaser` stripping PII, replacing identifiers with banded values (loan size band, region band), keeping only what the freemium tier is permitted to see.
- Static analysis or runtime assertion in tests confirming `LoanTeaser` type contains no field marked `sensitive` in `packages/contracts`.
- API endpoints `GET /v1/loan-cases/:id` and `GET /v1/match-results/:id` route through the access engine; lender callers get `full`, `teaser`, or `403` accordingly.
- Every access decision writes an `audit_event` with the structured reason.
- Lender Matched Case View screen (full) and Lender Teaser View screen (anonymised, with upgrade CTA) both built in `apps/web/src/portals/lender/`.
- `FreemiumTeaserCard` component used in the teaser screen.
- 100 % branch coverage on `evaluateAccess` and `projectTeaser`; property-based test asserting `projectTeaser` output never contains any value from the input's sensitive-field set; one E2E per outcome.

---

## EPIC-14 — Commission Engine & Ledger

**Goal:** Calculate commission at 0.15 % (paid subscribers) or 0.25 % (external lenders) only when a loan is confirmed completed, write the ledger entry and audit event atomically and idempotently, never on any other event.

**Depends on:** EPIC-12, EPIC-13.

**Deliverables:**

- `packages/domain/src/commission/` exposing `calculateCommission({ grossMinorUnits, subscriptionTier }) → { rateBps, commissionMinorUnits }` using `Math.floor((gross * rateBps) / 10_000)` — integer-only.
- `subscriptionTier ∈ {tier_1, tier_2, tier_3}` → 15 bps; `external` → 25 bps; `free` → throws `IneligibleForCommissionError`; matched cases without subscription → throws.
- Commission triggered only by `RecordLoanCompletionUseCase` which requires a `completion_evidence_id` referring to a verified completion record (signed lender statement + dated proof); any other status transition path that lands in `completed` is rejected.
- Use-case writes `commission_ledger` row and `audit_event` row in a single Prisma transaction; both rows reference the same `commission_event_id` for traceability.
- Idempotency: re-submitting the same completion evidence id returns the existing ledger row instead of creating a new one — enforced via `UNIQUE (loan_case_id, completion_evidence_id)` constraint.
- Ledger rows immutable: Postgres rule + repository guard prevents update/delete; corrections are reversal entries (negative amount) referencing the original.
- Admin Commission Management screen (`apps/web/src/portals/admin/commission/`) listing ledger entries via `CommissionLedgerRow`, with status filters, dispute action, export to CSV — displays backend-calculated commission only.
- 100 % branch coverage on `calculateCommission` and `RecordLoanCompletionUseCase`; property-based test asserting commission ≤ gross × rate for all gross values; concurrency test firing 10 parallel completions for the same evidence and asserting exactly one ledger row exists.

---

## EPIC-15 — Audit & Analytics Engine

**Goal:** Every match, access decision, override, and commission event lands in an immutable audit trail; every product/lender/broker/demand activity lands as a typed analytics event that admins can query.

**Depends on:** EPIC-12, EPIC-13, EPIC-14.

**Deliverables:**

- `audit_events` table append-only (DB rule blocks UPDATE/DELETE), columns: `id`, `event_type`, `actor_id`, `actor_org_id`, `subject_type`, `subject_id`, `algorithm_version`, `reason_payload jsonb`, `correlation_id`, `created_at`.
- `analytics_events` table append-only with a typed event taxonomy: `match_run_completed`, `lender_response_recorded`, `terms_issued`, `terms_accepted`, `loan_completed`, `product_paused`, `product_resumed`, `demand_received`, `lost_opportunity` — each with a documented payload schema in `packages/contracts`.
- Audit recorder `AuditRecorder.record(event)` — used by every engine and resource module; transactional with the originating write.
- Analytics recorder `AnalyticsRecorder.record(event)` — used at the same call sites; non-transactional, buffered.
- Admin Audit Viewer screen (`apps/web/src/portals/admin/audit/`) — search by subject, actor, event type, date range; match-replay drawer that re-runs eligibility/scoring/ranking for a stored `match_run_id` and shows the result alongside the historical record (read-only).
- Admin Analytics Dashboard (`apps/web/src/portals/admin/analytics/`) — volume, conversion funnel, response SLA, lender product health, broker quality, demand heatmap, lost-opportunity value — uses Recharts and is the one screen where dark mode is allowed.
- CSV export endpoint `GET /v1/audit/export` (admin/auditor roles only) with date-range, event-type filters; streams gzip.
- Integration test: every API write tested also asserts the corresponding audit event row exists with the expected fields. Integration test for analytics dashboard endpoints returning fixture-derived metrics.

---

## EPIC-16 — Frontend Platform Components & App Shell

**Goal:** The LedgerArc-specific composite components and per-portal app shells that every feature EPIC plugs into.

**Depends on:** EPIC-04.

**Deliverables:**

- Platform components in `packages/ui/src/platform/`: `LoanStatusBadge`, `SubscriptionTierBadge`, `ScoreBar` (with mandatory plain-English explanation), `FreemiumTeaserCard`, `DataCompletenessMeter`, `CommissionLedgerRow`, `EligibilityRejectionChip` — each with story, accessibility test, and unit tests.
- `AppShell` with TopNav + Sidebar variants per portal (`broker`, `lender`, `admin`), page header, breadcrumb, content grid.
- Standard screen templates: `ListScreen`, `DetailScreen`, `WizardScreen`, `DashboardScreen` — used by all subsequent feature screens.
- Routing set up in `apps/web/src/router.tsx` with code-split portal routes and authenticated route guards reading the user's role/tier from the auth context.
- TanStack Query client provider with: cache time defaults, retry policy, error handler routing to `Toast`, suspense disabled.
- Typed API client `apps/web/src/api/client.ts` generated from the contracts package — every endpoint is a typed function returning a typed result.
- `@axe-core/react` running in dev and CI; one E2E asserting all three portal shells render and pass axe with no violations.

---

## EPIC-17 — Broker Portal Feature Set

**Goal:** Brokers can run the full workflow: intake → submit → review matches → compare terms → communicate.

**Depends on:** EPIC-07, EPIC-12, EPIC-16.

**Deliverables:**

- Broker Loan Intake Wizard (already delivered in EPIC-07) wired into the AppShell with WizardScreen template.
- Broker Loan Dashboard (already delivered in EPIC-07) wired into the AppShell with DashboardScreen template.
- Broker Match Results screen (`apps/web/src/portals/broker/match-results/`) — ranked products from EPIC-12, `ScoreBar` per row, `EligibilityRejectionChip` for excluded products with a toggle to show/hide them, compare drawer, request-terms CTA writing back via API.
- Broker Terms Comparison screen (`apps/web/src/portals/broker/terms-comparison/`) — side-by-side comparison of gross/net loan, rate, fees, conditions, speed, proc fee, notes; shortlist, accept, request-amendment actions.
- Case Communication screen (`apps/web/src/portals/broker/communication/`) — message thread per case with lender questions, document requests, status updates.
- TanStack Query hooks per feature in `apps/web/src/portals/broker/api/`.
- E2E test covering "broker creates loan → reviews matches → compares terms → accepts an offer".

---

## EPIC-18 — Lender Portal Feature Set

**Goal:** Lenders can manage products, see matches at the access level they are entitled to, and issue terms.

**Depends on:** EPIC-08, EPIC-13, EPIC-16.

**Deliverables:**

- Lender Dashboard (`apps/web/src/portals/lender/dashboard/`) — matched opportunities (full or teaser depending on tier), product health metrics, conversion metrics.
- Lender Product Criteria Editor (already delivered in EPIC-08) wired into the AppShell.
- Lender Matched Case View (full-access detail) screen — loan summary, documents, broker details, risk flags, accept/decline/request-info actions.
- Lender Teaser View screen — anonymised banded demand preview, lost-opportunity value, upgrade prompt linking to the subscription flow.
- Lender Terms Submission screen (`apps/web/src/portals/lender/terms/`) — issue indicative or formal terms (rate, fees, conditions, required documents, validity period), manage updates and withdrawals; uses the shared Zod terms schema.
- TanStack Query hooks per feature.
- Two E2E tests: "Tier 1 lender views full case, issues terms"; "free lender sees only teaser preview and upgrade CTA".

---

## EPIC-19 — Admin Portal Feature Set

**Goal:** Platform staff can manage sources, scoring rules, commission, audit, and analytics.

**Depends on:** EPIC-06, EPIC-11, EPIC-14, EPIC-15, EPIC-16.

**Deliverables:**

- Admin Source Management screen (already delivered in EPIC-06) wired into the AppShell.
- Admin Rule & Score Management screen (`apps/web/src/portals/admin/scoring/`) — manage scoring weights and eligibility rules (weights, thresholds, test mode against historical fixtures, publish, rollback). Publish triggers a new `scoring_weight_versions` or `eligibility_rule_versions` row; nothing in production reads draft weights.
- Admin Commission Management screen (already delivered in EPIC-14) wired into the AppShell.
- Admin Audit Viewer screen (already delivered in EPIC-15) wired into the AppShell.
- Admin Analytics Dashboard (already delivered in EPIC-15) wired into the AppShell, dark mode toggle on this screen only.
- E2E test covering "admin publishes a new weight version, sees test-mode preview, publishes, sees next match run use the new version".

---

## EPIC-20 — ML V2 Governed Scoring

**Goal:** Augment the V1 rules-based scoring with ML predictions (response, terms, completion, price, decline, broker-quality) behind a governance gate that logs feature inputs, model version, and explanation for every prediction.

**Depends on:** EPIC-11, EPIC-15.

**Deliverables:**

- Feature store schema and ingestion job populating per-loan, per-lender, per-broker feature vectors from `analytics_events`.
- Model registry table `model_versions` with `id`, `name`, `version`, `trained_at`, `metrics jsonb`, `status` (`shadow` | `active` | `retired`).
- Inference service `MLInferenceService.predict(modelName, features) → { value, explanation, modelVersion }` calling the model behind a feature flag; shadow-mode predictions are logged but not used for ranking.
- ML-augmented ranking path enabled per scoring-weight-version flag; explanations include both rules-based and ML contributions, clearly labelled.
- Every prediction logged to `ml_inference_events` with feature snapshot, model version, output, and a SHAP-style top-3 contributor list.
- Admin screen in the Analytics dashboard comparing ML vs rules outcomes for the same historical fixtures (precision, recall, calibration).
- Tests: 100 % branch coverage on the inference adapter and feature-vector builder; shadow-mode toggle test confirming ranking is unchanged when ML is in shadow.

---

## EPIC-21 — Observability, Deployment, and Production Readiness

**Goal:** The platform runs in production with logging, metrics, tracing, alerting, backups, and a documented release process.

**Depends on:** all prior EPICs.

**Deliverables:**

- Structured JSON logging across `apps/api` with correlation id propagation; one log line per request including method, path, status, duration, user id, org id.
- Prometheus metrics endpoint `/metrics` exposing request count/duration histograms, DB query duration, ingestion errors counter, commission ledger writes counter, match-run duration histogram.
- OpenTelemetry tracing on every Fastify route and Prisma query; traces exported to the configured OTLP endpoint.
- Grafana dashboards (committed as JSON in `infra/grafana/`): API latency, match-run throughput, commission ledger health, ingestion errors, audit-event volume.
- Alert rules (committed as YAML in `infra/alerts/`): API 5xx > 1 %, DB connection pool saturated, match-run failure rate > 1 %, commission ledger write failures > 0.
- Dockerfile per app, multi-stage builds, distroless final image, no secrets baked in.
- `docker-compose.yml` for local dev (Postgres + API + Web).
- IaC (Terraform in `infra/terraform/`) provisioning: managed Postgres, container registry, container runner (Cloud Run or ECS — choice in ADR), object storage for documents, secrets manager, KMS, VPC.
- Backup policy: daily Postgres snapshots, 30-day retention, monthly tested restore script in `infra/scripts/restore.sh`.
- Deployment runbook in `docs/runbooks/deploy.md`: how to release, how to roll back, how to gate by feature flag.
- Incident runbooks in `docs/runbooks/` for: failed match run, commission discrepancy, audit-event write failure, ingestion backlog, auth provider outage.
- Pen-test report from at least one external review filed in `docs/security/`; every critical/high finding closed or risk-accepted with sign-off.
- Production smoke test suite (`pnpm smoke`) hitting the deployed API for: auth, create loan, list products, run match, view audit event, export CSV.
