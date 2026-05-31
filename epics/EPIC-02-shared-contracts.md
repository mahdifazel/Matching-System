# EPIC-02 — Shared Canonical Contracts (`packages/contracts`)

**Goal:** Publish the Zod schemas that define every domain object once, so backend and frontend can never disagree about what a loan case, a lender product, or a status looks like.

**Depends on:** EPIC-01.

**Deliverables:**

- `LoanCaseSchema` Zod object covering loan details, borrower, security, exit strategy, documents, and consent record.
- `LenderProductSchema` covering identity, criteria, pricing, versioned criteria pointer.
- `LoanStatus`, `SubscriptionTier`, `OrganisationType` enums exported as both Zod enums and TypeScript unions.
- `CommissionRate` constants module (15 bps paid, 25 bps external).
- `MatchResultSchema`, `CommissionLedgerEntrySchema`, `AuditEventSchema`, `AnalyticsEventSchema`, `AccessDecisionSchema`, `LoanTeaserSchema`.
- Inferred TypeScript types and a documented public index.
- 100 % branch coverage on every schema refinement.
- Package README documenting the change protocol.

---

## Tasks

### EPIC-02-T01 · LoanCase schema and supporting sub-schemas

**Description:**
Define `LoanCaseSchema` in `packages/contracts/src/loan-case.ts`. The schema models a full loan case as it travels between ingestion, the matching engines, and the portals. It composes sub-schemas: `LoanDetailsSchema` (amount as `bigint` minor units, currency ISO 4217, term in months 1–360, purpose enum, loan type enum), `BorrowerSchema` (entity type, country of incorporation ISO 3166-1 alpha-2, credit history flags), `SecuritySchema` (asset type enum, valuation in minor units, LTV computed and verified ≤ 100 %), `ExitStrategySchema` (enum + free-text notes capped at 2 000 chars), `DocumentRefSchema` (id, type enum, presence boolean, uploaded_at), `ConsentRecordSchema` (timestamp, consent_text_version, ip, user_agent). Use Zod refinements to enforce cross-field invariants (e.g. amount > 0, valuation > 0, LTV math agrees with declared amount and valuation within 0.01 %). Money is always `z.bigint().nonnegative()` in minor units — no floats anywhere.

**Acceptance Criteria:**

- [ ] `LoanCaseSchema.parse(...)` accepts a valid fixture and produces an object where `details.amountMinorUnits` is typed `bigint`.
- [ ] Parsing a case with `details.amountMinorUnits` as a JavaScript `number` is rejected.
- [ ] Parsing a case where `security.valuationMinorUnits` is zero is rejected with a field-level error path `["security","valuationMinorUnits"]`.
- [ ] Parsing a case where the declared LTV disagrees with `amount / valuation` by more than 0.01 % is rejected with a path on the disagreeing field.
- [ ] Parsing a case missing `consent` is rejected with path `["consent"]`.
- [ ] `type LoanCase = z.infer<typeof LoanCaseSchema>` is exported and used in unit tests as a type annotation without error.

**Technical Notes:**
Sensitive fields (borrower name, registration number) MUST be tagged via a parallel `sensitiveFields` constant array used by EPIC-13's teaser projection to assert PII is stripped. Use `z.bigint()` for money, parsed from JSON-safe strings if input arrives over HTTP.

**Dependencies:** EPIC-01-T08.

**Complexity:** M

---

### EPIC-02-T02 · LenderProduct schema with versioned criteria pointer

**Description:**
Define `LenderProductSchema` in `packages/contracts/src/lender-product.ts`. Models a lender product as published. Composes `ProductIdentitySchema` (id, lender_org_id, name, sku), `ProductCriteriaSchema` (loan size band as min/max `bigint` minor units, term band in months, LTV cap as integer percent, loan types accepted, regions, borrower types accepted, exclusions array), `ProductPricingSchema` (rate range as integer basis points, fees as `bigint` minor units), `ProductCriteriaVersionRef` (criteria_version_id, effective_from, effective_to nullable). Refinements: min ≤ max for all bands, LTV cap 0–100, rate min ≤ rate max. Status enum: `draft`, `active`, `paused`, `archived`.

**Acceptance Criteria:**

- [ ] `LenderProductSchema.parse(...)` accepts a valid fixture and produces a typed `LenderProduct`.
- [ ] A product whose `criteria.loanSizeMinMinorUnits > criteria.loanSizeMaxMinorUnits` is rejected with path on `loanSizeMinMinorUnits` and a clear message.
- [ ] A product whose `criteria.ltvCapPercent` is 0 or >100 is rejected.
- [ ] A product whose `pricing.rateMinBps > pricing.rateMaxBps` is rejected.
- [ ] `ProductCriteriaVersionRef` requires `criteria_version_id`; missing it is rejected with path `["criteriaVersion","criteria_version_id"]`.
- [ ] Snapshot test confirms every error message is plain English.

**Technical Notes:**
Criteria are versioned but the version table lives in the database (EPIC-03). The schema here only references the version id — it does not store the criteria history itself.

**Dependencies:** EPIC-01-T08.

**Complexity:** M

---

### EPIC-02-T03 · Status and tier enums

**Description:**
Define and export enums used everywhere in the platform: `LoanStatus` (`draft | matching | shared | terms_received | completed | withdrawn`), `OrganisationType` (`broker | lender | platform`), `OrganisationStatus` (`pending | verified | suspended`), `OrganisationChannel` (`api | portal | csv | excel | public_form | connector`), `SubscriptionTier` (`free | tier_1 | tier_2 | tier_3 | external`), `ProductStatus` (`draft | active | paused | archived`), `CommissionStatus` (`pending | invoiced | paid | disputed | reversed`), `AccessOutcome` (`full | teaser | denied`). Each enum is exported as a Zod enum and a TypeScript union type. Each transition between states (where applicable) is declared as a constant `LOAN_STATUS_TRANSITIONS` map used by the loan-case state machine.

**Acceptance Criteria:**

- [ ] `LoanStatus.parse("draft")` succeeds; `LoanStatus.parse("Draft")` is rejected.
- [ ] `type LoanStatus = z.infer<typeof LoanStatusSchema>` is a union of the six string literals.
- [ ] `LOAN_STATUS_TRANSITIONS["draft"]` returns the array `["matching", "withdrawn"]` (or equivalent declarative form) and excludes other states.
- [ ] Importing any enum from `@ledgerarc/contracts` in `apps/api` does not pull in DOM types.
- [ ] An exhaustive switch in TypeScript over `LoanStatus` (no `default` case) produces a compile error if a new variant is added without updating the switch.

**Technical Notes:**
Use `z.enum([...])` for compile-time exhaustiveness. Avoid TypeScript `enum` keyword; prefer discriminated string unions for tree-shaking.

**Dependencies:** EPIC-01-T08.

**Complexity:** S

---

### EPIC-02-T04 · Commission rate constants module

**Description:**
Define `packages/contracts/src/commission-rates.ts` exporting `PAID_RATE_BPS = 15` and `EXTERNAL_RATE_BPS = 25` as `const` integers, plus `rateForTier(tier: SubscriptionTier): number` mapping the tiered subscriptions to their basis-points rate. `free` and unknown tiers throw a typed `IneligibleTierError`. Export a `RATE_VERSION` integer constant that bumps when the commission rate changes — every commission row in EPIC-14 records this version.

**Acceptance Criteria:**

- [ ] `rateForTier("tier_1")`, `rateForTier("tier_2")`, `rateForTier("tier_3")` each return `15`.
- [ ] `rateForTier("external")` returns `25`.
- [ ] `rateForTier("free")` throws `IneligibleTierError` with the tier name in the message.
- [ ] `PAID_RATE_BPS` and `EXTERNAL_RATE_BPS` are typed `number` and declared `as const`.
- [ ] Attempting to reassign `PAID_RATE_BPS` at compile time produces a TypeScript error.

**Technical Notes:**
Basis points are integers. No floats anywhere. Commission calculation lives in EPIC-14; this module only owns the rate table.

**Dependencies:** EPIC-02-T03.

**Complexity:** S

---

### EPIC-02-T05 · Match-related schemas (MatchResult, RejectionReason)

**Description:**
Define `MatchResultSchema` in `packages/contracts/src/matching.ts`. Models a single product-vs-case outcome after the eligibility, scoring, and ranking pipeline. Fields: `productId`, `caseId`, `eligibilityPass: boolean`, `rejectionReasons: EligibilityRejection[]` (each `{ code, dimension, expected, actual, message }` with code from a string-literal enum), `scoreComponents: ScoreComponent[]` (each `{ layer: 'base'|'lenderQuality'|'brokerQuality'|'commercial', dimension, raw: number, weight: number, weighted: number, explanation }`), `finalScore: number` (0–1 inclusive), `rank: number` (1-based integer), `explanationForBroker: string`, `explanationForLender: string`, `algorithmVersionId`, `scoringWeightVersionId`, `eligibilityRuleVersionId`, `producedAt`.

**Acceptance Criteria:**

- [ ] A valid `MatchResult` parses and yields typed access to every field.
- [ ] `finalScore` outside [0, 1] is rejected with a precise path.
- [ ] `rank < 1` or non-integer rank is rejected.
- [ ] `rejectionReasons` non-empty when `eligibilityPass: true` is rejected (refinement).
- [ ] `scoreComponents` with `weighted !== raw * weight` (within 1e-9) is rejected.
- [ ] Every algorithm/weight/rule version id is required and rejected when missing.

**Technical Notes:**
The schema is the public contract. The actual eligibility codes, score dimensions, and explanation strings are owned by EPIC-10/11/12. Keep this schema permissive enough to accept any code/dimension string but strict on numeric invariants.

**Dependencies:** EPIC-02-T01, EPIC-02-T02, EPIC-02-T03.

**Complexity:** M

---

### EPIC-02-T06 · Commission ledger entry schema

**Description:**
Define `CommissionLedgerEntrySchema` in `packages/contracts/src/commission-ledger.ts`. Models a single immutable row in the commission ledger. Fields: `id`, `loanCaseId`, `lenderOrgId`, `subscriptionTier`, `grossLoanMinorUnits: bigint`, `rateBps: number` (integer, value taken from EPIC-02-T04 constants), `rateVersion: number`, `commissionMinorUnits: bigint` (integer minor units), `status: CommissionStatus`, `completionEvidenceId: string`, `algorithmVersionId: string`, `commissionEventId: string`, `createdAt: string` (ISO-8601 UTC). Refinement: `commissionMinorUnits === floor(grossLoanMinorUnits * BigInt(rateBps) / 10_000n)`.

**Acceptance Criteria:**

- [ ] A row whose `commissionMinorUnits` disagrees with the formula is rejected with path on `commissionMinorUnits`.
- [ ] `grossLoanMinorUnits` or `commissionMinorUnits` provided as JavaScript `number` is rejected.
- [ ] `rateBps` outside the set `{15, 25}` is rejected (refinement consulting EPIC-02-T04 constants).
- [ ] `completionEvidenceId` is required and the schema documents that it points to a verified completion record.
- [ ] `createdAt` not a valid ISO-8601 UTC timestamp is rejected.
- [ ] Status `paid` is permitted; status `draft` (not in the enum) is rejected.

**Technical Notes:**
The ledger is append-only by DB constraint (EPIC-03) and by domain rule (EPIC-14). This schema is the on-the-wire contract only.

**Dependencies:** EPIC-02-T03, EPIC-02-T04.

**Complexity:** M

---

### EPIC-02-T07 · Audit and analytics event schemas

**Description:**
Define `AuditEventSchema` and `AnalyticsEventSchema` in `packages/contracts/src/events.ts`. `AuditEvent`: `id`, `eventType` (string enum: `auth.login`, `auth.permission_denied`, `org.verified`, `role.granted`, `role.revoked`, `loan.status_changed`, `product.criteria_updated`, `match.run_completed`, `access.decision`, `commission.recorded`, `commission.reversed`), `actorId`, `actorOrgId`, `subjectType`, `subjectId`, `algorithmVersionId` (optional), `reasonPayload: Record<string, unknown>` (validated by a discriminated union keyed on `eventType`), `correlationId`, `createdAt`. `AnalyticsEvent`: `id`, `eventType` (`match_run_completed`, `lender_response_recorded`, `terms_issued`, `terms_accepted`, `loan_completed`, `product_paused`, `product_resumed`, `demand_received`, `lost_opportunity`), `payload: discriminated union by eventType`, `producedAt`.

**Acceptance Criteria:**

- [ ] An `AuditEvent` with `eventType: "commission.recorded"` requires `reasonPayload.ledgerEntryId` and rejects if missing.
- [ ] An `AnalyticsEvent` with `eventType: "loan_completed"` requires `payload.loanCaseId` and `payload.completedAt`.
- [ ] An audit event with an unknown `eventType` is rejected.
- [ ] An audit event missing `correlationId` is rejected (every audit event must be tied to a request or job correlation id).
- [ ] Both schemas reject `createdAt`/`producedAt` strings that are not ISO-8601 UTC.

**Technical Notes:**
Use `z.discriminatedUnion("eventType", [...])` for `reasonPayload` and `payload` to keep type narrowing tight. The taxonomy is a contract — adding a new event type requires updating both schemas and the EPIC-15 recorders in the same PR.

**Dependencies:** EPIC-02-T03.

**Complexity:** M

---

### EPIC-02-T08 · Access decision and loan teaser schemas

**Description:**
Define `AccessDecisionSchema` and `LoanTeaserSchema` in `packages/contracts/src/access.ts`. `AccessDecision`: `subjectType: "loan_case"|"match_result"`, `subjectId`, `lenderUserId`, `lenderOrgId`, `outcome: AccessOutcome`, `reasonCode` (string enum: `full_access_via_subscription`, `teaser_via_free_tier`, `teaser_via_external_route`, `denied_no_route`, `denied_org_suspended`, `denied_case_withdrawn`), `route: "subscription"|"external"|"none"`, `decidedAt`. `LoanTeaser`: a strict subset of `LoanCase` with PII removed and identifiers replaced by banded values (loan size band as `'<500k'|'500k-1m'|'1m-5m'|'5m+'`, region band as ISO region code only, sector band). The schema includes a `superRefine` that fails if any field name from `LoanCaseSchema.sensitiveFields` (EPIC-02-T01) appears in the teaser object.

**Acceptance Criteria:**

- [ ] An `AccessDecision` with `outcome: "denied"` and `reasonCode: "full_access_via_subscription"` is rejected by a cross-field refinement.
- [ ] An `AccessDecision` with `outcome: "teaser"` and `route: "none"` is rejected.
- [ ] `LoanTeaser.parse` rejects an input containing any key listed in `LoanCaseSchema.sensitiveFields`.
- [ ] `LoanTeaser` requires `sizeBand`, `regionBand`, `sectorBand`; missing any is rejected.
- [ ] A property-based test using `fast-check` over 1 000 random `LoanCase` fixtures confirms no PII field name appears in the corresponding `LoanTeaser`.

**Technical Notes:**
The `sensitiveFields` array is the single source of truth for what is "sensitive". Adding a new sensitive field on `LoanCase` requires adding it to that list — the teaser refinement then automatically enforces it.

**Dependencies:** EPIC-02-T01, EPIC-02-T03.

**Complexity:** M

---

### EPIC-02-T09 · Package public surface, types, and README

**Description:**
Author `packages/contracts/src/index.ts` re-exporting every schema, every inferred type, and every enum/constants module. Add a `packages/contracts/README.md` documenting: the purpose of the package, the rule that schemas may only change in backwards-compatible ways within a major version, the process for breaking changes (major bump + migration note in `EPICS.md` + announcement in PR description), and a table mapping each schema to the EPICs that own its behaviour. Confirm tree-shakability by ensuring `index.ts` re-exports specific named symbols, not `export *`.

**Acceptance Criteria:**

- [ ] `import { LoanCaseSchema, type LoanCase, LoanStatus, PAID_RATE_BPS } from "@ledgerarc/contracts"` resolves and type-checks in `apps/api` and `apps/web`.
- [ ] Bundling `apps/web` with only `LoanStatus` imported does not pull in `CommissionLedgerEntrySchema` (verified by inspecting the production bundle for the absence of that symbol's identifier).
- [ ] `packages/contracts/README.md` contains a section "Change protocol" describing the breaking-change rule verbatim from CLAUDE.md Section 5.
- [ ] No symbol is exported from a file other than `index.ts` — verified by an ESLint rule (`import/no-restricted-paths` or similar) on consumers.
- [ ] The README's schema→EPIC table includes every schema authored in T01–T08.

**Technical Notes:**
Backend importing a contracts schema is the only acceptable way to validate input at API boundaries. Frontend importing the same schema is the only acceptable way to validate forms. There must not be a parallel "frontend types" file anywhere.

**Dependencies:** EPIC-02-T01, EPIC-02-T02, EPIC-02-T03, EPIC-02-T04, EPIC-02-T05, EPIC-02-T06, EPIC-02-T07, EPIC-02-T08.

**Complexity:** S
