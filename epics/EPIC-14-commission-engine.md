# EPIC-14 — Commission Engine & Ledger

**Goal:** Calculate commission at 0.15 % (paid subscribers) or 0.25 % (external lenders) only when a loan is confirmed completed, write the ledger entry and audit event atomically and idempotently, never on any other event.

**Depends on:** EPIC-12, EPIC-13.

**Deliverables:**

- `calculateCommission` pure integer function.
- `RecordLoanCompletionUseCase` requiring verified completion evidence.
- Atomic ledger + audit write in one transaction.
- Idempotency via UNIQUE on (caseId, evidenceId).
- Immutability via DB triggers and repository guards.
- Reversal entries for corrections.
- Admin Commission Management screen.
- Concurrency + property tests.

---

## Tasks

### EPIC-14-T01 · `calculateCommission` pure integer function

**Description:**
Implement `packages/domain/src/commission/calculate.ts` exporting `calculateCommission({ grossMinorUnits: bigint, subscriptionTier: SubscriptionTier }): { rateBps: number, rateVersion: number, commissionMinorUnits: bigint }`. Uses `EPIC-02-T04`'s rate constants. Formula: `commissionMinorUnits = (grossMinorUnits * BigInt(rateBps)) / 10_000n` (integer division floors naturally with bigint). Throws `IneligibleForCommissionError` for `free` tier and `IneligibleForCommissionError` if subscription is missing. Returns `RATE_VERSION` from the constants module so the ledger row records which rate table applied.

**Acceptance Criteria:**

- [ ] `calculateCommission({ grossMinorUnits: 1_000_000n, subscriptionTier: "tier_2" })` returns `{ rateBps: 15, commissionMinorUnits: 1_500n }`.
- [ ] `calculateCommission({ grossMinorUnits: 1_000_000n, subscriptionTier: "external" })` returns `{ rateBps: 25, commissionMinorUnits: 2_500n }`.
- [ ] `calculateCommission({ grossMinorUnits: 7n, subscriptionTier: "tier_1" })` returns `commissionMinorUnits: 0n` (floor of 7 × 15 / 10 000 = 0).
- [ ] `calculateCommission({ subscriptionTier: "free", ... })` throws `IneligibleForCommissionError`.
- [ ] 100 % branch coverage; property-based test asserts `commission * 10_000n <= gross * BigInt(rateBps)` and `(commission + 1n) * 10_000n > gross * BigInt(rateBps)` (floor invariant).
- [ ] No `Number` or float arithmetic anywhere in the file — verified by ESLint rule.

**Technical Notes:**
Floor is correct: under-charging by a fraction of a penny is preferable to over-charging, which would invite disputes. Document this in the function's header comment.

**Dependencies:** EPIC-02-T03, EPIC-02-T04.

**Complexity:** S

---

### EPIC-14-T02 · `RecordLoanCompletionUseCase`

**Description:**
Implement `apps/api/src/modules/commission/application/record-completion-use-case.ts` exposing `execute({ loanCaseId, lenderOrgId, completionEvidenceId, actorId }): Promise<CommissionLedgerEntry>`. Sequence inside `withinTransaction`: (a) load completion evidence; reject if not verified, (b) verify the loan case is in `terms_received` status, (c) compute commission via `calculateCommission`, (d) insert one `commission_ledger` row with the immutable fields, (e) transition loan case status to `completed`, (f) write one `audit.commission.recorded` event referencing the ledger row. Returns the inserted row.

**Acceptance Criteria:**

- [ ] Use case rejects if `completionEvidence.status !== 'verified'` with `error.code = "COMPLETION_EVIDENCE_NOT_VERIFIED"`.
- [ ] Use case rejects if loan case status is not `terms_received` with `error.code = "CASE_NOT_READY_FOR_COMPLETION"`.
- [ ] Use case writes exactly one ledger row and one audit event in the same transaction — verified by rolling back the transaction and confirming zero rows.
- [ ] The audit event's `reasonPayload.ledgerEntryId` matches the inserted row's id and `reasonPayload.algorithmVersionId` is set.
- [ ] The endpoint `POST /v1/commission/record-completion` invokes this use case and is restricted to `platform_admin` and `lender_admin` (own org).
- [ ] Coverage ≥ 95 %.

**Technical Notes:**
Status transition is the only allowed path to `completed`. No other code path may set this status — verified by a custom ESLint rule or a code-review checklist.

**Dependencies:** EPIC-14-T01, EPIC-07-T02.

**Complexity:** M

---

### EPIC-14-T03 · Idempotency via UNIQUE (caseId, evidenceId)

**Description:**
Add a DB UNIQUE constraint on `commission_ledger (loan_case_id, completion_evidence_id)`. The use-case from T02 catches the unique-violation error from the DB and returns the existing row instead of throwing. The HTTP response is identical for first call and idempotent replay (200 OK with the row body).

**Acceptance Criteria:**

- [ ] Calling `POST /v1/commission/record-completion` twice with the same `loanCaseId` and `completionEvidenceId` results in exactly one row in `commission_ledger` — verified by count assertion.
- [ ] Both calls return 200 with identical bodies.
- [ ] The second call does not emit a second `audit.commission.recorded` event.
- [ ] Calling with a different `completionEvidenceId` for the same case (e.g. correcting evidence) is rejected with 409 `error.code = "CASE_ALREADY_HAS_COMMISSION"` — corrections must use reversal entries (T05).
- [ ] Concurrency test: 10 parallel calls with the same key result in exactly one row.

**Technical Notes:**
The UNIQUE constraint is the only authoritative guard — application-level checks are advisory and race-prone. The use-case catches the constraint violation and gracefully returns the existing row.

**Dependencies:** EPIC-14-T02.

**Complexity:** S

---

### EPIC-14-T04 · Ledger immutability enforcement

**Description:**
Ensure `commission_ledger` rows cannot be updated or deleted via any path. DB trigger (from EPIC-03-T04) blocks `UPDATE` and `DELETE`. Repository for `commission_ledger` throws `AppendOnlyViolationError` on any update call (EPIC-03-T05's `mode: "append-only"`). Status changes on a ledger row (e.g. `pending` → `invoiced`) are handled by writing new "status history" rows in `commission_ledger_status_events` (append-only) — the ledger row itself never changes its `status` column.

**Acceptance Criteria:**

- [ ] `UPDATE commission_ledger SET status='paid' WHERE id=X` returns a Postgres error from the trigger — verified by direct SQL test.
- [ ] `DELETE FROM commission_ledger WHERE id=X` returns the same class of error.
- [ ] The repository's `updateStatus` method writes a `commission_ledger_status_events` row (append-only) — the ledger's `status` column is read as the latest status event's value via a view.
- [ ] Integration test: marking a ledger entry as `paid` produces one new status event row, zero modifications to the ledger row.
- [ ] Coverage on the repository's status-write path is 100 %.

**Technical Notes:**
A view `commission_ledger_with_status` exposes ledger + computed current status for read use. Reports use the view, writes go through the status-events path.

**Dependencies:** EPIC-14-T02.

**Complexity:** M

---

### EPIC-14-T05 · Reversal entries for corrections

**Description:**
Implement `POST /v1/commission/:id/reverse` taking a reason. Inserts a new `commission_ledger` row with `commissionMinorUnits = -original.commissionMinorUnits`, `status: 'reversed'`, and `reversalOfId = original.id`. Emits `audit.commission.reversed`. The original row is unchanged (immutability). The view `commission_ledger_net_by_case` returns the sum of positive and reversal entries per case so reports show the net commission.

**Acceptance Criteria:**

- [ ] Reversing an entry creates a new row with negative `commissionMinorUnits` and `reversalOfId` referencing the original.
- [ ] The original row's `commissionMinorUnits` is unchanged.
- [ ] Reversing an already-reversed entry is rejected with `error.code = "ALREADY_REVERSED"`.
- [ ] Reversing a row with `status: 'paid'` requires `platform_admin` and a reason of ≥ 50 chars.
- [ ] The net view returns 0 for a fully-reversed case.

**Technical Notes:**
Money never disappears — every change is a new row. This is core accounting hygiene; do not shortcut it for "simplicity".

**Dependencies:** EPIC-14-T04.

**Complexity:** M

---

### EPIC-14-T06 · Admin Commission Management screen

**Description:**
Implement `apps/web/src/portals/admin/commission/` listing ledger entries via `<CommissionLedgerRow>` (EPIC-16-T01) in a `Table`. Columns: case id, lender, gross, rate, commission, status, date. Filters: date range, status, lender, tier. Actions per row: view detail (drawer), mark invoiced, mark paid, mark disputed, reverse. CSV export of filtered results. Status transitions invoke status-event endpoints; reversal invokes the reversal endpoint.

**Acceptance Criteria:**

- [ ] Screen renders 1 000 rows in < 200 ms via virtualisation.
- [ ] All money values render via `<Input variant="money">` display formatting — never raw decimals.
- [ ] Mark-as-paid action confirms via AlertDialog; on confirm, calls API and refreshes the row.
- [ ] Reverse action opens a Modal requiring a reason; on submit, calls reversal endpoint and shows both rows in the table.
- [ ] CSV export streams the filtered query — clicking export triggers download without freezing the UI.
- [ ] axe-core test passes with zero violations.

**Technical Notes:**
Money displayed via Intl.NumberFormat — never via custom string-building. Use the tokens for currency symbol colour and weight.

**Dependencies:** EPIC-04-T08, EPIC-14-T04, EPIC-14-T05, EPIC-16-T01.

**Complexity:** L

---

### EPIC-14-T07 · Concurrency and property-based test suite

**Description:**
Author the test suite covering: 10 parallel completion calls produce one ledger row; property test asserting commission ≤ gross × rate / 10 000 for any gross and tier; deterministic replay test (calling with the same inputs produces identical rows and audit events); rollback test (forcing a failure mid-use-case leaves zero rows); reversal arithmetic test (sum of positive + reversal equals zero).

**Acceptance Criteria:**

- [ ] Concurrency test uses Promise.all of 10 use-case invocations against the Testcontainers DB; final row count is exactly 1.
- [ ] Property test runs ≥ 1 000 random valid inputs and asserts the formula invariant in every case.
- [ ] Replay test asserts the second call returns the same ledger row id and a single row exists.
- [ ] Rollback test injects a thrown error after the ledger write but before the audit write; transaction rolls back; zero rows in both tables.
- [ ] Coverage on `modules/commission/` ≥ 95 %; 100 % branch coverage on `calculateCommission` and `RecordLoanCompletionUseCase`.

**Technical Notes:**
The concurrency test is the most important production-realism test in the engine. Run it in CI on every PR.

**Dependencies:** EPIC-14-T03, EPIC-14-T05.

**Complexity:** M
