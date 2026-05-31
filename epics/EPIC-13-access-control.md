# EPIC-13 — Access Control Engine

**Goal:** Decide what each lender sees for each loan case — full case, anonymised teaser, or denied — based on role, organisation, commercial route, and subscription tier; produce safe teaser projections.

**Depends on:** EPIC-06, EPIC-07, EPIC-12.

**Deliverables:**

- `evaluateAccess` pure function returning `AccessDecision`.
- `projectTeaser` pure function with provable PII stripping.
- API access enforcement on loan-case and match-result endpoints.
- Audit events on every access decision.
- Lender Matched Case View (full).
- Lender Teaser View (anonymised).
- Test coverage of all three outcomes.

---

## Tasks

### EPIC-13-T01 · `evaluateAccess` pure function

**Description:**
Implement `packages/domain/src/access/evaluate.ts` exporting `evaluateAccess({ lenderUser, lenderOrg, loanCase, matchResult, commercialRoute }): AccessDecision`. Returns `{ outcome: 'full' | 'teaser' | 'denied', reasonCode, route: 'subscription' | 'external' | 'none', decidedAt }`. Rules: paid tier subscription with route `subscription` → `full`. Free tier → `teaser` (via `teaser_via_free_tier`). External lenders with active commercial route → `full`; without route → `teaser` (via `teaser_via_external_route`). Suspended org → `denied`. Withdrawn or deleted loan case → `denied`. Match result not present (lender was not in match run candidates) → `denied`.

**Acceptance Criteria:**

- [ ] `evaluateAccess` with a Tier 1 lender and verified org returns `outcome: 'full', route: 'subscription'`.
- [ ] `evaluateAccess` with a free tier lender returns `outcome: 'teaser', reasonCode: 'teaser_via_free_tier'`.
- [ ] `evaluateAccess` with a suspended org returns `outcome: 'denied', reasonCode: 'denied_org_suspended'` regardless of tier.
- [ ] `evaluateAccess` with a withdrawn case returns `outcome: 'denied', reasonCode: 'denied_case_withdrawn'`.
- [ ] 100 % branch coverage; every `reasonCode` enum value is produced by at least one test.
- [ ] The function never throws — it returns a decision for every valid input shape.

**Technical Notes:**
This function is the most-audited piece of code in the platform. Keep it tiny, readable, and free of branching beyond what the rules require.

**Dependencies:** EPIC-02-T08, EPIC-06-T01.

**Complexity:** M

---

### EPIC-13-T02 · `projectTeaser` projection with PII stripping

**Description:**
Implement `packages/domain/src/access/project-teaser.ts` exporting `projectTeaser(loanCase): LoanTeaser`. Strips every field listed in `LoanCaseSchema.sensitiveFields` and produces banded values: `sizeBand` (`<500k | 500k-1m | 1m-5m | 5m+`), `regionBand` (ISO region code only — country, not city), `sectorBand` (industry sector only). Includes a runtime assertion that the output passes `LoanTeaserSchema.parse` and does not contain any key from `sensitiveFields`.

**Acceptance Criteria:**

- [ ] `projectTeaser(fullCase)` returns an object that `LoanTeaserSchema.parse` accepts.
- [ ] `projectTeaser(fullCase)` output contains zero keys from `LoanCaseSchema.sensitiveFields` — runtime assertion + property test over 1 000 random cases.
- [ ] A loan amount of 600 000 returns `sizeBand: '500k-1m'`.
- [ ] A loan amount of 5 000 001 returns `sizeBand: '5m+'`.
- [ ] Borrower name, registration number, contact details, security address all stripped — verified individually.
- [ ] 100 % branch coverage on the projection logic.

**Technical Notes:**
The runtime assertion is not a test — it runs on every call so any future schema change that adds a sensitive field is caught in production immediately. Throw `TeaserProjectionError` on assertion failure.

**Dependencies:** EPIC-02-T01, EPIC-02-T08.

**Complexity:** M

---

### EPIC-13-T03 · API access enforcement on loan and match endpoints

**Description:**
Modify `GET /v1/loan-cases/:id` (EPIC-07-T01) and add `GET /v1/match-results/:id` to route through `evaluateAccess` for any caller who is `lender_user` or `lender_admin`. On `outcome: 'full'`, return the full resource. On `outcome: 'teaser'`, return the projected teaser only. On `outcome: 'denied'`, return 403 with `error.code` matching the decision's `reasonCode`. Every call writes an `access.decision` audit event.

**Acceptance Criteria:**

- [ ] A Tier 1 lender calling `GET /v1/loan-cases/:id` for a case where they are a match candidate receives the full body.
- [ ] A free-tier lender calling the same endpoint receives the teaser body — all sensitive fields absent.
- [ ] A suspended lender receives 403 with the expected error code.
- [ ] Every call (including denied) emits exactly one `access.decision` audit event with `outcome`, `reasonCode`, `route` in payload.
- [ ] A lender calling for a case where they are not a match candidate receives 404 (not 403) to prevent existence enumeration.
- [ ] Coverage on the endpoint handler ≥ 95 % including all three outcomes.

**Technical Notes:**
The 404-not-403 for non-candidate cases is consistent with EPIC-07. Access decisions are always logged because the audit trail is the compliance evidence.

**Dependencies:** EPIC-13-T01, EPIC-13-T02, EPIC-07-T01.

**Complexity:** M

---

### EPIC-13-T04 · Lender Matched Case View (full access)

**Description:**
Implement `apps/web/src/portals/lender/case/:id` rendering the full case for authorised lenders. Sections: loan summary (amount, term, type, purpose), borrower (entity, country, credit flags), security (asset, valuation, LTV), exit, documents (list with download links — backed by signed URLs from EPIC-07-T03), broker details, risk flags surfaced by EPIC-15 analytics. Actions: accept (proceed to terms submission flow EPIC-18), decline (with reason), request info (opens message thread EPIC-17).

**Acceptance Criteria:**

- [ ] Screen loads full case data in < 1 s.
- [ ] If the API returns 403 with `error.code = "denied_org_suspended"`, the screen shows an EmptyState with the reason and no case data.
- [ ] Documents render as a list with download buttons; clicking download fetches a signed URL and triggers download without navigating away.
- [ ] Accept action confirms via AlertDialog and routes to the terms submission flow.
- [ ] Decline action opens a Modal with a required reason textarea (min 20 chars).
- [ ] axe-core test passes with zero violations.

**Technical Notes:**
The screen does not call `evaluateAccess` itself — it trusts the API's response. Frontend trust of API authorisation is correct here; double-checking on the client would invite drift bugs.

**Dependencies:** EPIC-04-T07, EPIC-13-T03, EPIC-16-T01.

**Complexity:** L

---

### EPIC-13-T05 · Lender Teaser View (anonymised)

**Description:**
Implement `apps/web/src/portals/lender/teaser/:id` rendering the projected teaser for free-tier or external lenders. Uses `<FreemiumTeaserCard>` (EPIC-16-T01) showing banded size/region/sector, an estimated lost-opportunity value, and an "Upgrade to see full case" CTA linking to the subscription flow. Explicitly shows no broker name, no borrower details, no document list.

**Acceptance Criteria:**

- [ ] Screen renders the teaser body returned from the API; no field shown is in `LoanCaseSchema.sensitiveFields`.
- [ ] Banded values render as labels (e.g. "£500k–£1m") not raw numbers.
- [ ] The "Upgrade" CTA is keyboard-reachable and routes to a placeholder upgrade screen (real subscription flow out of scope for this EPIC).
- [ ] Lost-opportunity value is shown with currency and rounded to two significant figures.
- [ ] axe-core test passes with zero violations.
- [ ] A Playwright assertion confirms no sensitive field name appears in the rendered DOM tree text content.

**Technical Notes:**
The teaser is intentionally minimal. Adding any data to it requires updating `LoanTeaserSchema` and re-running EPIC-13-T02's property tests.

**Dependencies:** EPIC-16-T01, EPIC-13-T03.

**Complexity:** M

---

### EPIC-13-T06 · Outcome-driven test suite (full, teaser, denied)

**Description:**
Author an integration test suite with one test per access outcome × per reason code. For each, set up the relevant fixture (suspended org, free tier, external lender with route, etc.), call the API, assert the response body and audit event. The suite also includes a Playwright E2E per outcome rendering the corresponding UI screen.

**Acceptance Criteria:**

- [ ] Every `reasonCode` value has at least one named test producing it.
- [ ] Each test asserts both the HTTP response and the audit event row.
- [ ] One Playwright E2E per outcome (`full`, `teaser`, `denied`) drives the lender portal and asserts the rendered DOM matches expectations.
- [ ] Suite runs in CI in under 90 s.
- [ ] Coverage on `modules/access/` ≥ 95 %.

**Technical Notes:**
Use the test data factories from EPIC-03-T08 with overrides for tier/status to construct each scenario quickly.

**Dependencies:** EPIC-13-T03, EPIC-13-T04, EPIC-13-T05.

**Complexity:** M
