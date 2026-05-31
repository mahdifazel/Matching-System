# EPIC-15 — Audit & Analytics Engine

**Goal:** Every match, access decision, override, and commission event lands in an immutable audit trail; every product/lender/broker/demand activity lands as a typed analytics event that admins can query.

**Depends on:** EPIC-12, EPIC-13, EPIC-14.

**Deliverables:**

- `audit_events` and `analytics_events` tables with append-only enforcement.
- `AuditRecorder` and `AnalyticsRecorder` services.
- Admin Audit Viewer with match replay.
- Admin Analytics Dashboard (dark mode allowed).
- CSV export endpoint.
- Tests asserting parity between writes and event rows.

---

## Tasks

### EPIC-15-T01 · `AuditRecorder` service and append-only guarantees

**Description:**
Implement `apps/api/src/modules/audit/application/audit-recorder.ts` exposing `record(event: AuditEventInput): Promise<void>`. Validates via `AuditEventSchema` (EPIC-02-T07), enriches with `correlationId` from `AsyncLocalStorage`, writes to `audit_events`. Runs inside the calling transaction when one exists (so the audit is rolled back with the originating write); writes outside transactions if none is active. Replaces the temporary recorder stub from EPIC-05.

**Acceptance Criteria:**

- [ ] `record` rejects an input missing required fields with `ValidationError`.
- [ ] When called inside `withinTransaction`, the audit row is rolled back if the outer transaction aborts — verified.
- [ ] `correlationId` is read from ALS context and required — calling outside any request context throws unless an explicit `correlationId` override is passed.
- [ ] The recorder is the only writer to `audit_events` — verified by ESLint rule restricting `prisma.audit_events.create` to this file.
- [ ] Records ≥ 1 000 events/sec on the CI runner under benchmark.

**Technical Notes:**
The recorder is a thin wrapper but it is the policy point: append-only behaviour, schema validation, correlation propagation. Centralising prevents drift.

**Dependencies:** EPIC-02-T07, EPIC-03-T05.

**Complexity:** M

---

### EPIC-15-T02 · `AnalyticsRecorder` service with buffered writes

**Description:**
Implement `apps/api/src/modules/analytics/application/analytics-recorder.ts` exposing `record(event: AnalyticsEventInput): void` (fire-and-forget). Buffers events in memory up to a configurable batch size or duration (default 100 events / 5 s) then flushes to `analytics_events` in one INSERT. Failures during flush are logged and retried up to 3 times with backoff; permanent failures emit an alert metric (EPIC-21) and drop the batch (analytics is not transactional with business writes).

**Acceptance Criteria:**

- [ ] `record` returns synchronously without awaiting the DB write.
- [ ] Flushing 100 events takes a single INSERT (multi-row) — verified by query logs.
- [ ] On flush failure, retries occur with 1 s, 2 s, 4 s backoff; after 3 failures the batch is dropped and `analytics.flush_failed` metric increments by 1.
- [ ] Process shutdown flushes the buffer before exit (handles `SIGTERM`).
- [ ] Coverage on the recorder ≥ 90 % including the failure path.

**Technical Notes:**
Analytics events are not money-critical, so dropping a batch under sustained failure is acceptable in exchange for not blocking business writes. Alerting catches the condition for investigation.

**Dependencies:** EPIC-02-T07, EPIC-03-T05.

**Complexity:** M

---

### EPIC-15-T03 · Admin Audit Viewer screen with match replay

**Description:**
Implement `apps/web/src/portals/admin/audit/`. List view: filter by subject type, subject id, actor id, event type, date range. Detail drawer per event showing structured payload with syntax highlighting. Match replay: for events of type `match.run_completed`, a "Replay" button loads the historical match run (algorithm/weight/rule versions stored on the row) and re-runs eligibility/scoring/ranking against the current code, then renders the historical vs current results side by side as a read-only comparison. Replay results are not persisted.

**Acceptance Criteria:**

- [ ] List loads with filters applied via URL query string; deep links restore filtered state.
- [ ] Detail drawer renders the JSON payload with collapsible sections and a "copy as JSON" button.
- [ ] Match replay button runs the same `RunMatchUseCase` logic in a dry-run mode and renders a comparison table; differences are highlighted.
- [ ] Replay never writes to the DB — verified by an integration test asserting zero row changes after a replay.
- [ ] Access restricted to `platform_admin` and `auditor` roles.
- [ ] axe-core test passes with zero violations.

**Technical Notes:**
Replay reuses `RunMatchUseCase` with an injected dry-run flag that swaps repositories for in-memory fakes seeded from the historical state. The dry-run path is the only place that swap is allowed.

**Dependencies:** EPIC-04-T07, EPIC-04-T08, EPIC-12-T03, EPIC-15-T01.

**Complexity:** XL

---

### EPIC-15-T04 · Admin Analytics Dashboard

**Description:**
Implement `apps/web/src/portals/admin/analytics/` showing platform-health charts via Recharts. Metrics: monthly match-run volume, conversion funnel (matched → shared → terms received → completed), response SLA (median time-to-terms by lender tier), lender product health (active vs paused, by tier), broker quality distribution, demand heatmap by region and sector, lost-opportunity value (sum of teaser cases that never upgraded). Time range filter: 7d / 30d / 90d / custom. This screen is the one place where dark mode (EPIC-04-T02) is enabled.

**Acceptance Criteria:**

- [ ] All charts render within 2 s for 90 days of data on a seeded fixture.
- [ ] Time range filter updates all charts within 1 s.
- [ ] Dark-mode toggle is present in the screen header and persists via a screen-level `<ThemeProvider theme="dark">`.
- [ ] Empty-state for a chart with no data renders `<EmptyState>` — not a blank chart.
- [ ] Every chart includes a screen-reader-only description of the data (e.g. "Bar chart: response SLA by tier, Tier 1 median 18 hours, Tier 2 median 36 hours").
- [ ] Recharts components use token colours via CSS variables — no hex literals.
- [ ] axe-core test passes; charts pass via accessible alternative content.

**Technical Notes:**
Recharts colour sequence is defined once in `packages/ui/src/charts/colors.ts` referencing tokens. No chart specifies its own colours.

**Dependencies:** EPIC-04-T07, EPIC-15-T02.

**Complexity:** XL

---

### EPIC-15-T05 · Audit CSV export endpoint

**Description:**
Implement `GET /v1/audit/export?from=<date>&to=<date>&eventType=<type>` streaming gzip CSV. Access restricted to `platform_admin` and `auditor`. Stream is paginated cursor under the hood so 1 M+ rows are exportable without loading into memory. Response headers: `Content-Type: application/gzip`, `Content-Disposition: attachment; filename="audit-export-<from>-<to>.csv.gz"`.

**Acceptance Criteria:**

- [ ] Exporting 100 k rows completes in < 30 s on CI runner.
- [ ] Memory usage during export stays under 200 MB regardless of row count.
- [ ] CSV columns: `id, event_type, actor_id, actor_org_id, subject_type, subject_id, algorithm_version, reason_payload, correlation_id, created_at`.
- [ ] `reason_payload` column is JSON-encoded and properly CSV-escaped (quotes escaped, embedded commas/newlines respected).
- [ ] Non-admin caller receives 403.

**Technical Notes:**
Use Node streams (`stream.pipeline`) for the gzip + CSV chain. Do not buffer.

**Dependencies:** EPIC-15-T01.

**Complexity:** M

---

### EPIC-15-T06 · Write-to-event parity tests

**Description:**
Author tests asserting that every API write known to require an audit event produces exactly one such event with the expected `eventType` and `subjectId`. This is a parity matrix test: for each (endpoint, expected-event-type) pair, hit the endpoint, query the audit log, assert the event exists. Run on every PR. Run an equivalent matrix for analytics events.

**Acceptance Criteria:**

- [ ] The matrix covers every endpoint listed in EPIC-06–EPIC-14 that should produce an audit event — at least 30 endpoints.
- [ ] Each row is a single test that calls the endpoint and asserts the audit event.
- [ ] Missing or extra audit events fail the test with a clear message indicating which event type was expected.
- [ ] Suite runs in CI in under 60 s.
- [ ] Analytics matrix covers all 9 analytics event types from EPIC-02-T07.

**Technical Notes:**
The matrix is a single test file with table-driven cases. Adding an audit-producing endpoint means adding a row — failure to add the row produces an undocumented audit-gap, caught at PR time.

**Dependencies:** EPIC-15-T01, EPIC-15-T02.

**Complexity:** M
