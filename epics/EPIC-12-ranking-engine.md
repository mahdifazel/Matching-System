# EPIC-12 — Ranking Engine

**Goal:** Combine all score layers into a final ordered list of products with a human-readable explanation per row, for both broker and lender consumption.

**Depends on:** EPIC-11.

**Deliverables:**

- `rankResults` pure function with deterministic tiebreak.
- `RankingService` persisting final rank and final score.
- `RunMatchUseCase` orchestrating eligibility → scoring → ranking.
- Broker Match Results screen reading API output (never recomputing scores).
- End-to-end pipeline integration test.

---

## Tasks

### EPIC-12-T01 · `rankResults` pure function

**Description:**
Implement `packages/domain/src/ranking/rank.ts` exporting `rankResults(scoredResults: MatchResultDraft[], finalWeights): RankedResult[]`. Each result has all four layer scores from EPIC-11. `finalWeights` declares the per-layer combination (`{ base: number, lenderQuality: number, brokerQuality: number, commercial: number }` summing to 1.0). Output: `RankedResult` with `finalScore`, `rank` (1-based integer), `scoreBreakdown` (component list from all layers), `explanationForBroker`, `explanationForLender`. Deterministic: stable order on score ties, broken by product id ascending.

**Acceptance Criteria:**

- [ ] `rankResults(N items, weights)` returns N items with ranks 1..N, no duplicates, no gaps.
- [ ] Two results with identical `finalScore` are tiebroken by `productId` ascending — verified.
- [ ] `finalScore === sum(layer.score * layerWeight)` for each result, within 1e-9.
- [ ] Calling `rankResults` 1 000 times with the same input produces identical output.
- [ ] 100 % branch coverage; property-based test asserts ranks are a permutation of 1..N for any valid input.

**Technical Notes:**
The two explanations differ because broker and lender care about different aspects. Broker explanation highlights commercial route and likelihood of acceptance; lender explanation highlights loan fit and broker quality. Both reference the same numeric data.

**Dependencies:** EPIC-11-T01.

**Complexity:** M

---

### EPIC-12-T02 · `RankingService` and final-score persistence

**Description:**
Implement `apps/api/src/modules/matching/application/ranking-service.ts` exposing `runForMatchRun(matchRunId): Promise<void>`. Reads scored rows from EPIC-11-T06, calls `rankResults`, persists `finalScore`, `rank`, `scoreBreakdown`, `explanationForBroker`, `explanationForLender` on each `match_results` row inside one transaction. Failures mark the run `failed` and roll back.

**Acceptance Criteria:**

- [ ] After `runForMatchRun`, every eligible `match_results` row has `finalScore`, `rank`, and both explanation strings populated.
- [ ] Ranks are 1..N with no duplicates for the run — verified by a count + uniqueness assertion.
- [ ] Rejected rows (eligibility failed) have `rank = null` and `finalScore = null`.
- [ ] Failure during ranking marks the run `failed` and leaves the prior scored state intact (transaction rollback).
- [ ] Coverage ≥ 95 %.

**Technical Notes:**
`rank` is null for rejected products to make queries simple (`WHERE rank IS NOT NULL ORDER BY rank` lists matched products in order).

**Dependencies:** EPIC-12-T01, EPIC-11-T06.

**Complexity:** M

---

### EPIC-12-T03 · `RunMatchUseCase` orchestrating the pipeline

**Description:**
Implement `apps/api/src/modules/matching/application/run-match-use-case.ts` exposing `execute(caseId, options): Promise<MatchRunSummary>`. Sequence: (a) create `match_runs` row with all version ids, (b) call `EligibilityService.runForLoanCase`, (c) call `ScoringService.runForMatchRun`, (d) call `RankingService.runForMatchRun`, (e) mark run `completed` and emit `match.run_completed` audit + analytics events. `options.algorithmVersionId` optional override (admin test mode); default reads the active version.

**Acceptance Criteria:**

- [ ] Calling `execute(caseId)` end-to-end produces one `match_runs` row with `status: completed` and N `match_results` rows.
- [ ] The use case is the only public entry point — eligibility/scoring/ranking services are not exposed via HTTP endpoints individually.
- [ ] Failure at any sub-step marks the run `failed`, audit event records the failing step, and no partial results survive.
- [ ] Calling `execute` twice for the same case within 5 minutes returns the existing run summary (idempotency via case + version dedupe), unless `options.force = true`.
- [ ] The endpoint `POST /v1/loan-cases/:id/match` invokes this use case and is restricted to `broker` (own org) and `platform_admin`.

**Technical Notes:**
The 5-minute dedupe window prevents accidental double-runs but allows deliberate re-runs after fixing a loan case. Document the window in `docs/runbooks/matching.md`.

**Dependencies:** EPIC-10-T06, EPIC-11-T06, EPIC-12-T02.

**Complexity:** L

---

### EPIC-12-T04 · Broker Match Results screen

**Description:**
Implement `apps/web/src/portals/broker/match-results/` displaying the ranked products for a case. Uses the `Table` primitive (EPIC-04-T08) with columns: rank, product name, lender, `<ScoreBar>` for final score, estimated rate range, speed indicator, explanation (truncated, expandable). A side toggle shows ineligible products with `<EligibilityRejectionChip>` per rejection. A compare drawer (`<Drawer>`) lets the broker pick up to 4 products to compare side by side. "Request terms" button per row writes back via API (EPIC-18).

**Acceptance Criteria:**

- [ ] Screen loads in < 1 s for a case with 200 products.
- [ ] Scores rendered via `<ScoreBar>` come from the API `finalScore` field — verified by a test that mocks the API with a known value and asserts the rendered width.
- [ ] No score arithmetic happens in the browser — verified by ESLint rule banning multiplication/division operators in this folder against score-typed values (custom rule).
- [ ] Compare drawer enforces max 4 products with disabled state on the 5th selection attempt.
- [ ] Ineligible products are hidden by default; toggling shows them with chips listing rejection reasons.
- [ ] axe-core test passes with zero violations.

**Technical Notes:**
Frontend NEVER recomputes scores. Always render what the API returned. This is a compliance and audit requirement.

**Dependencies:** EPIC-04-T08, EPIC-16-T01, EPIC-12-T02.

**Complexity:** L

---

### EPIC-12-T05 · End-to-end pipeline integration test

**Description:**
Author an integration test running the full pipeline against Testcontainers Postgres. Setup: seed two lenders with three products each (some active, one paused), one broker with one fully-specified loan case. Action: call `RunMatchUseCase.execute(caseId)`. Assertions: exactly one `match_runs` row with `completed`; 6 `match_results` rows with appropriate eligibility outcomes (paused product is rejected with `code = "PRODUCT_NOT_ACTIVE"`); ranks are 1..N for eligible rows, null for rejected; final scores are deterministic given the seeded fixtures.

**Acceptance Criteria:**

- [ ] Test passes against Testcontainers Postgres in under 10 s.
- [ ] Test asserts every row in `match_results` has the expected eligibility outcome.
- [ ] Test asserts deterministic final scores match a snapshot — re-running the test produces identical scores.
- [ ] One audit event of type `match.run_completed` exists and references the correct algorithm/weight/rule versions.
- [ ] Test runs in CI on every PR and on `main`.

**Technical Notes:**
Snapshot test on final scores guards against silent regressions in scoring logic. Updates require explicit `pnpm test -u` and a commit-message tag.

**Dependencies:** EPIC-12-T03.

**Complexity:** M
