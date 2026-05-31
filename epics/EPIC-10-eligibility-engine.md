# EPIC-10 — Eligibility Engine (Layer 1)

**Goal:** A pure function that decides whether a lender product is even possible for a given loan case, producing structured rejection reasons when it is not.

**Depends on:** EPIC-02, EPIC-07, EPIC-08.

**Deliverables:**

- `evaluateEligibility(loanCase, productWithCriteria, rules)` pure function.
- Composable predicates for every hard rule.
- `EligibilityResult` with structured rejections.
- `eligibility_rule_versions` table + loader.
- Property-based tests on every predicate.
- Performance: 1 loan vs 1 000 products in < 50 ms.
- Application service persisting results.

---

## Tasks

### EPIC-10-T01 · Composable predicates library

**Description:**
Implement `packages/domain/src/eligibility/predicates/` — one file per predicate, each exporting a pure function `Predicate = (loanCase, criteria) → PredicateResult` where `PredicateResult = { pass: true } | { pass: false, reason: EligibilityRejection }`. Predicates: `withinLoanSizeBand`, `withinTermBand`, `withinLtvCap`, `loanTypeAccepted`, `regionAccepted`, `borrowerTypeAccepted`, `notInExclusions`, `productStatusActive`, `appetiteOn`. Each predicate has no I/O.

**Acceptance Criteria:**

- [ ] Every predicate is a function taking `(loanCase, criteria)` and returning the typed result — no third argument, no closures over external state.
- [ ] `withinLoanSizeBand` returns `pass: false` with `reason.code = "LOAN_SIZE_OUT_OF_BAND"` when `loanCase.amountMinorUnits` is outside the band; `reason.expected` reports the band and `reason.actual` reports the amount.
- [ ] `withinLtvCap` rejects when `(amount / valuation) > cap` with proper integer arithmetic — no float comparisons.
- [ ] Each predicate has 100 % branch coverage with both boundary cases tested.
- [ ] Each predicate's rejection reason `message` is a single plain-English sentence under 120 chars.

**Technical Notes:**
LTV calculation: `(amount * 100n) / valuation` compared to `cap * 1n`. Use bigint throughout for amounts and integer math for percent comparisons.

**Dependencies:** EPIC-02-T01, EPIC-02-T02.

**Complexity:** M

---

### EPIC-10-T02 · `evaluateEligibility` composition function

**Description:**
Implement `packages/domain/src/eligibility/evaluate.ts` exporting `evaluateEligibility(loanCase, productWithCriteria, rules: EligibilityRuleSet): EligibilityResult`. Runs every predicate from the rule set in declared order, collects every failing predicate's rejection reason (does not short-circuit), and returns `{ pass: boolean, reasons: EligibilityRejection[] }` where `pass = reasons.length === 0`. Pure, no I/O.

**Acceptance Criteria:**

- [ ] A case-and-product pair that violates two predicates returns `pass: false` with both reasons in `reasons` (order matches predicate declaration order).
- [ ] A pair that violates none returns `pass: true` with empty `reasons`.
- [ ] The function never throws on valid input — predicate failures are returned as data.
- [ ] Calling `evaluateEligibility` 1 000 times with the same input produces identical output (deterministic).
- [ ] 100 % branch coverage including the "all pass" and "all fail" paths.

**Technical Notes:**
Do not short-circuit. Collecting all rejection reasons gives the UI a full diagnostic for why a product is excluded — critical for the broker's "fix your loan" experience.

**Dependencies:** EPIC-10-T01.

**Complexity:** S

---

### EPIC-10-T03 · `eligibility_rule_versions` table and rule loader

**Description:**
Implement the rule version registry. `eligibility_rule_versions` row: `id`, `version` (semver), `predicateRefs: jsonb` (array of `{ name, params? }`), `status: 'draft'|'active'|'retired'`, `effectiveFrom`, `createdBy`, `createdAt`. The active rule version is the row with `status: active` and the latest `effectiveFrom`. The loader `loadRuleSet(versionId): Promise<EligibilityRuleSet>` reads the row, validates the `predicateRefs`, and assembles the rule set by mapping each `name` to the predicate function from T01.

**Acceptance Criteria:**

- [ ] Two `active` rows for eligibility at the same time are forbidden by a partial unique index — verified.
- [ ] `loadRuleSet(unknownVersionId)` throws `NotFoundError`.
- [ ] `loadRuleSet(versionWithUnknownPredicateName)` throws `RuleSetCorruptError` listing the unknown name.
- [ ] Promoting a draft rule version to active also retires the prior active version atomically (one transaction).
- [ ] An admin endpoint `POST /v1/admin/eligibility-rules/:id/activate` is the only way to promote — restricted to `platform_admin`.

**Technical Notes:**
The matching pipeline never reads "the current rule" — it always passes a `ruleVersionId` (the one active when the match run started). This guarantees deterministic replays.

**Dependencies:** EPIC-10-T01, EPIC-03-T05.

**Complexity:** M

---

### EPIC-10-T04 · Property-based tests for boundary conditions

**Description:**
Author property-based tests using `fast-check` for every predicate. Properties include: `withinLoanSizeBand(amount=min)` and `withinLoanSizeBand(amount=max)` both `pass: true`; `withinLoanSizeBand(amount=min-1)` and `withinLoanSizeBand(amount=max+1)` both `pass: false`; `withinLtvCap(amount, valuation, cap)` where `floor(amount * 100 / valuation) ≤ cap` always passes and the strict inverse always fails; combination tests across two and three predicates. 200 generated examples per property.

**Acceptance Criteria:**

- [ ] All property tests pass with at least 200 generated examples each.
- [ ] Each test runs in under 500 ms.
- [ ] Boundary explicit cases (min, min-1, max, max+1) are individually asserted alongside the generators.
- [ ] Property tests are stable — running the suite 10 times in a row produces identical results given the same seed.
- [ ] Failures produce a minimal counterexample (fast-check's default shrinking).

**Technical Notes:**
Use fast-check's `fc.bigInt` for amount/valuation generation. Pin the seed for CI reproducibility.

**Dependencies:** EPIC-10-T02.

**Complexity:** M

---

### EPIC-10-T05 · Performance benchmark (1 loan vs 1 000 products)

**Description:**
Author a benchmark (Vitest with `bench` mode or a standalone script) that evaluates one loan case against 1 000 randomised products and asserts total time < 50 ms on the CI runner. Runs as part of CI and fails the build if the budget is exceeded by more than 20 %.

**Acceptance Criteria:**

- [ ] Benchmark file `packages/domain/src/eligibility/bench.test.ts` runs in CI and reports median + p99 latency.
- [ ] Median < 50 ms on the CI runner; p99 < 100 ms.
- [ ] Benchmark uses a deterministic seed for product generation so reruns are comparable.
- [ ] Regression of > 20 % from a baseline (stored in `bench-baseline.json` committed to the repo) fails the build.
- [ ] The baseline can be updated by an opt-in PR that runs `pnpm bench:update` and commits the new file.

**Technical Notes:**
Run benchmarks on Linux CI runner with a single concurrency to avoid noise. Skip benchmarks on macOS PR runs (still run on CI Linux).

**Dependencies:** EPIC-10-T02.

**Complexity:** S

---

### EPIC-10-T06 · `EligibilityService` application service

**Description:**
Implement `apps/api/src/modules/matching/application/eligibility-service.ts` exposing `runForLoanCase(caseId): Promise<MatchRun>`. The service: (a) creates a `match_runs` row with status `running` and the active rule/weight/algorithm versions, (b) loads the loan case and the candidate set of products (active + appetite-on), (c) calls `evaluateEligibility` for each pair, (d) writes a `match_results` row per pair with `eligibilityPass` and `rejectionReasons` JSON, (e) emits one `match.run_completed` audit event. Errors during the run are caught, logged, the match run is marked `failed`, and the audit event records the failure reason.

**Acceptance Criteria:**

- [ ] `runForLoanCase` produces one `match_runs` row and N `match_results` rows for N candidate products — verified by counting rows.
- [ ] Every `match_results` row references the same `algorithmVersionId`, `eligibilityRuleVersionId` consulted at run start.
- [ ] A failure mid-run (simulated via a thrown error from a predicate) marks the run `failed` and writes the audit event with the error.
- [ ] No partial `match_results` are persisted on failure — verified by counting rows after a failed run.
- [ ] Coverage on the service ≥ 95 %; the orchestration loop is fully exercised including the failure path.

**Technical Notes:**
The candidate set loader is parameterised so EPIC-11 can filter to "already-passed-eligibility" products for the scoring step. Use `withinTransaction` so a partial run is rolled back atomically.

**Dependencies:** EPIC-10-T03, EPIC-03-T05.

**Complexity:** M
