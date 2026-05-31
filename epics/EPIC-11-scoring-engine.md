# EPIC-11 — Scoring Engine (Layers 2–4)

**Goal:** For every eligible product, compute base suitability, lender quality, broker/source quality, and commercial weighting as pure, versioned, weight-driven scores with structured explanations.

**Depends on:** EPIC-10.

**Deliverables:**

- Weight registry table + loader.
- `baseSuitability`, `lenderQuality`, `brokerQuality`, `commercialWeight` pure functions.
- Nightly recompute jobs for lender and broker quality inputs.
- 100 % branch coverage on every scoring function.
- `ScoringService` orchestration.

---

## Tasks

### EPIC-11-T01 · Scoring weight registry and loader

**Description:**
Implement `scoring_weight_versions` table: `id`, `version` (semver), `layerWeights: jsonb` (per-layer dimension weights summing to 1.0), `status: 'draft'|'active'|'retired'`, `effectiveFrom`, `createdBy`, `createdAt`. The loader `loadWeights(weightVersionId): Promise<WeightSet>` returns the JSON parsed and validated by a Zod schema asserting weights sum to within 1e-6 of 1.0 per layer. Admin endpoint `POST /v1/admin/scoring-weights/:id/activate` promotes a draft to active (one active row at a time via partial unique index).

**Acceptance Criteria:**

- [ ] `loadWeights(id)` returns a typed `WeightSet` for a valid row.
- [ ] Loading a row whose weights do not sum to 1.0 throws `WeightSetCorruptError` with the offending layer name and actual sum.
- [ ] Promoting a new active weight version atomically retires the prior active row.
- [ ] Two `active` weight versions at the same time are forbidden — verified by a concurrent activation test producing one 409.
- [ ] Activation requires `platform_admin` and writes an audit event `weights.activated` with prior and new version ids.

**Technical Notes:**
Weights live in the DB so admins can adjust them without redeploying. EPIC-19 builds the UI for managing them.

**Dependencies:** EPIC-10-T03.

**Complexity:** M

---

### EPIC-11-T02 · `baseSuitability` scoring function

**Description:**
Implement `packages/domain/src/scoring/base-suitability.ts` exporting `baseSuitability(loanCase, product, weights): { score: number, components: ScoreComponent[] }`. Dimensions include: amount fit (how centred the loan is within the product's band — closer to mid = higher), term fit, LTV headroom, region match strength, loan type match strength. Each dimension produces a raw score in `[0, 1]`. The final score is the weighted sum; components include `{ layer: 'base', dimension, raw, weight, weighted, explanation }`.

**Acceptance Criteria:**

- [ ] `baseSuitability(case, product, weights)` returns `score ∈ [0, 1]`.
- [ ] For a loan exactly at the midpoint of the product's loan size band, the amount-fit dimension's `raw = 1.0`.
- [ ] For a loan at the band edges, the amount-fit `raw ≈ 0.5` (configurable curve, but deterministic).
- [ ] `score === sum(components.map(c => c.weighted))` within 1e-9.
- [ ] 100 % branch coverage; property-based test asserts `score ∈ [0, 1]` over 1 000 random valid pairs.
- [ ] Explanation strings are plain English, ≤ 100 chars, and reference the dimension.

**Technical Notes:**
Use a simple triangular curve for "fit" dimensions: 1 at midpoint, 0 outside band. Document the curve in a header comment for future reviewers.

**Dependencies:** EPIC-11-T01.

**Complexity:** M

---

### EPIC-11-T03 · `lenderQuality` function and nightly recompute job

**Description:**
Implement `packages/domain/src/scoring/lender-quality.ts` exporting `lenderQuality(lenderStats, weights)`. Inputs are pre-aggregated per lender org: `responseRate`, `termsIssuedRate`, `completionRate`, `avgTimeToTermsHours`, `disputeRate`. Returns `score ∈ [0, 1]` and components. Implement a nightly cron job `RecomputeLenderQualityJob` that scans `analytics_events` (EPIC-15) over a rolling 90-day window, aggregates per-lender stats, and caches them on the `organisations` row (`lender_stats: jsonb`). The scoring function reads from the cache.

**Acceptance Criteria:**

- [ ] `lenderQuality({ responseRate: 1, termsIssuedRate: 1, completionRate: 1, avgTimeToTermsHours: 1, disputeRate: 0 }, weights)` returns `score === 1` within 1e-9.
- [ ] `lenderQuality({ responseRate: 0, ... })` returns `score < 0.5` (assuming response rate has > 0.5 weight).
- [ ] Nightly job processes 1 000 lenders in < 60 s on CI runner — verified by benchmark.
- [ ] Job is idempotent — running it twice produces identical cached stats.
- [ ] Cached stats include `computedAt` so the scoring function can detect stale caches (> 36 h triggers a warning log).
- [ ] 100 % branch coverage on `lenderQuality`.

**Technical Notes:**
The 90-day window is a tunable parameter (env var). Aggregation queries use indexed scans on `analytics_events.event_type` + `produced_at`.

**Dependencies:** EPIC-11-T01.

**Complexity:** L

---

### EPIC-11-T04 · `brokerQuality` function and nightly recompute job

**Description:**
Implement `packages/domain/src/scoring/broker-quality.ts` exporting `brokerQuality(brokerStats, weights)`. Inputs: `dataCompletenessAvg` (from EPIC-07-T06's `computeCompleteness`), `completionRate`, `disputeRate`, `volumeLast90Days`. Returns `score ∈ [0, 1]` and components. Implement nightly `RecomputeBrokerQualityJob` mirroring the lender job, caching on `organisations.broker_stats`.

**Acceptance Criteria:**

- [ ] `brokerQuality({ dataCompletenessAvg: 1, completionRate: 1, disputeRate: 0, volumeLast90Days: 50 }, weights)` returns score near 1.
- [ ] Brokers with no recent activity (`volumeLast90Days = 0`) get a baseline score derived from `dataCompletenessAvg` only.
- [ ] Job processes 1 000 brokers in < 60 s.
- [ ] Cached stats include `computedAt`.
- [ ] 100 % branch coverage on `brokerQuality`.

**Technical Notes:**
Brokers with insufficient history are not penalised harshly — the score floor for new brokers is 0.5, documented in the function header.

**Dependencies:** EPIC-11-T01.

**Complexity:** L

---

### EPIC-11-T05 · `commercialWeight` function

**Description:**
Implement `packages/domain/src/scoring/commercial-weight.ts` exporting `commercialWeight(subscriptionTier, route, weights)`. This dimension reflects the platform's commercial preferences: paid tiers (Tier 1–3) score higher than external; suspended or pending orgs score 0. Returns `{ score, components }`. Inputs are only the tier and route — no quality signals, no PII.

**Acceptance Criteria:**

- [ ] `commercialWeight("tier_1", "subscription", weights)` returns `score === 1`.
- [ ] `commercialWeight("external", "external", weights)` returns `score < 1` (configurable, default 0.7).
- [ ] `commercialWeight("free", _, _)` returns 0 (free tier is not commercially weighted into matching — they only see teasers).
- [ ] A suspended org returns 0 regardless of tier.
- [ ] 100 % branch coverage with one test per tier value.

**Technical Notes:**
Keep this function trivially auditable. The commercial layer is the most-scrutinised part of the scoring pipeline; any complexity here invites compliance questions.

**Dependencies:** EPIC-02-T03, EPIC-11-T01.

**Complexity:** S

---

### EPIC-11-T06 · `ScoringService` orchestration

**Description:**
Implement `apps/api/src/modules/matching/application/scoring-service.ts` exposing `runForMatchRun(matchRunId): Promise<void>`. Reads `match_results` rows from the run where `eligibilityPass = true`. For each, calls all four scoring functions using the run's weight version, persists `scoreComponents` (jsonb) and references `scoringWeightVersionId`. Failures mark the run `failed` and audit.

**Acceptance Criteria:**

- [ ] Calling `runForMatchRun` after EPIC-10-T06 produced eligible results writes scores to those rows and leaves rejected rows untouched.
- [ ] Each updated row has `scoreComponents` with entries from all four layers (base, lenderQuality, brokerQuality, commercial).
- [ ] Each row references the same `scoringWeightVersionId` as the parent `match_runs` row.
- [ ] A scoring failure for one row marks the entire run `failed` and rolls back any partial score writes within the same transaction.
- [ ] Coverage ≥ 95 % including the failure path.

**Technical Notes:**
Use `withinTransaction` for the full batch. Failures in any one row fail the whole run because partially-scored runs are not usable for ranking.

**Dependencies:** EPIC-11-T02, EPIC-11-T03, EPIC-11-T04, EPIC-11-T05, EPIC-10-T06.

**Complexity:** M
