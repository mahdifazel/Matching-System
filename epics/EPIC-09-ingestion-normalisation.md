# EPIC-09 — Ingestion Gateway & Data Normalisation

**Goal:** Accept loan and product data from API, portal, CSV/Excel, public web forms, and proprietary connectors, and normalise everything into the canonical schemas before it touches downstream engines.

**Depends on:** EPIC-07, EPIC-08.

**Deliverables:**

- Channel adapters: `api`, `portal`, `csv`, `excel`, `public_form`, `connector`.
- Mapping template store.
- CSV/Excel import endpoint with async processor.
- Duplicate detection via content hash.
- Public web form endpoint with CAPTCHA.
- Connector contract.
- Import results endpoint.
- Integration tests per channel.

---

## Tasks

### EPIC-09-T01 · Channel adapter contracts and API adapter

**Description:**
Define the `IChannelAdapter` interface in `apps/api/src/modules/ingestion/adapters/contract.ts`: `parse(payload, context) → CanonicalIntake`, where `CanonicalIntake` is a discriminated union (`{ kind: 'loan_case', value: LoanCase } | { kind: 'lender_product', value: LenderProduct }`). Implement the `api` adapter as the trivial case — it expects already-canonical JSON, validates via Zod, returns `CanonicalIntake`. Implement the `portal` adapter — it accepts the wizard payload from EPIC-07 and projects to canonical (mostly a pass-through). Both adapters fail with `ValidationError` on invalid input.

**Acceptance Criteria:**

- [ ] `apiAdapter.parse(validLoanCaseJson, ctx)` returns `{ kind: 'loan_case', value: <typed LoanCase> }`.
- [ ] `apiAdapter.parse(invalidJson, ctx)` throws `ValidationError` with structured Zod issues.
- [ ] `portalAdapter.parse(partialWizardState, ctx)` returns a partial canonical with the same data (no transformations apply on this adapter).
- [ ] Both adapters are pure (no DB or external calls) — verified by a test running them with no container injected.
- [ ] Coverage on both adapters ≥ 95 %.

**Technical Notes:**
The `context` passed into `parse` includes the calling user and org for audit purposes but not any I/O capability. Adapters never write — that is the orchestrator's job.

**Dependencies:** EPIC-07-T01, EPIC-08-T01.

**Complexity:** S

---

### EPIC-09-T02 · CSV and Excel adapters with mapping templates

**Description:**
Implement `csvAdapter` and `excelAdapter`. Each accepts a buffer + a `MappingTemplate` and yields a stream of `CanonicalIntake` items, one per row, plus an `IngestionError` row for any row that fails validation. `MappingTemplate` is `{ id, sourceId, kind: 'loan_case' | 'lender_product', columnMap: Record<canonicalField, sourceColumn>, transforms?: TransformSpec[] }`. Transforms include: trim, uppercase, parseInt, parseMinorUnits (string with currency code → bigint minor units), dateParse (multiple formats with explicit configuration). Adapters never write to DB.

**Acceptance Criteria:**

- [ ] `csvAdapter.parse(csvBuffer, mappingTemplate)` returns an async iterable that yields exactly one `CanonicalIntake` per valid row and one `IngestionError` per invalid row.
- [ ] A row mapped to `LoanCase` with malformed amount produces an `IngestionError` with `rowNumber`, `field: "amountMinorUnits"`, `reason: "INVALID_AMOUNT_FORMAT"`.
- [ ] `parseMinorUnits("£1,500.50")` with currency `GBP` returns `150050n` (bigint); `"abc"` throws a typed `TransformError`.
- [ ] Excel adapter handles `.xlsx` files using `xlsx` library and rejects `.xls` (legacy) with a clear error.
- [ ] CSV adapter streams a 100 MB file with constant memory (verified by memory benchmark).
- [ ] 100 % branch coverage on every transform.

**Technical Notes:**
Use `csv-parse` for streaming CSV. Use `xlsx` or `exceljs` for Excel — pick one and document. Streaming is mandatory; loading the file into memory is not acceptable for large imports.

**Dependencies:** EPIC-09-T01.

**Complexity:** L

---

### EPIC-09-T03 · Mapping template store

**Description:**
Implement `ingestion_mapping_templates` repository and endpoints: `GET /v1/ingestion/mapping-templates` (admin + lender-admin scoped), `POST /v1/ingestion/mapping-templates`, `PUT /v1/ingestion/mapping-templates/:id` (creates new version), `GET /v1/ingestion/mapping-templates/:id` (returns active version). Templates are versioned the same way as lender criteria (T02 in EPIC-08): every update inserts a new row, prior row's `effective_to` is set.

**Acceptance Criteria:**

- [ ] Creating a template stores one initial version with `effective_to: null`.
- [ ] Updating creates a second version and closes the first within one transaction.
- [ ] Importing using template id always reads the version active at import start time, not at row-process time — verified by integration test that updates the template mid-import.
- [ ] Template body validates via a Zod schema in `@ledgerarc/contracts` and rejects malformed `columnMap`.
- [ ] Coverage on the module ≥ 90 %.

**Technical Notes:**
Templates may be shared across multiple sources or scoped to one source — the `sourceId` field distinguishes.

**Dependencies:** EPIC-09-T01.

**Complexity:** M

---

### EPIC-09-T04 · CSV/Excel import endpoint and async processor

**Description:**
Implement `POST /v1/ingestion/imports` accepting a multipart upload (`file`, `mappingTemplateId`, `kind: 'loan_case'|'lender_product'`) and returning `{ importId, status: 'queued' }` immediately. A background worker reads the file via the adapter, validates each row, writes accepted rows to canonical tables (via the appropriate resource module's repositories) and rejected rows to `ingestion_errors`. The import row tracks `totalRows`, `acceptedRows`, `rejectedRows`, `status: 'queued'|'processing'|'completed'|'failed'`, `startedAt`, `finishedAt`. Workers can be in-process (dev) or external via a queue (production).

**Acceptance Criteria:**

- [ ] Uploading a 10-row CSV with 8 valid and 2 invalid rows results in an import with `totalRows: 10, acceptedRows: 8, rejectedRows: 2, status: 'completed'`.
- [ ] The 2 invalid rows appear in `ingestion_errors` with `rowNumber` and a structured `reason` payload.
- [ ] The import endpoint returns 202 immediately; processing happens out-of-band.
- [ ] A failure mid-import (e.g. DB outage) sets `status: failed` and stores the error; partially-processed rows remain committed (each row is its own transaction).
- [ ] Cancelling an import via `POST /v1/ingestion/imports/:id/cancel` halts the worker within 5 s and sets `status: cancelled`.

**Technical Notes:**
For dev, the worker can be a `setImmediate` chain. For production, plug a queue (`bullmq` on Redis is acceptable; document choice in ADR). Each row is its own transaction so failures are localised.

**Dependencies:** EPIC-09-T02, EPIC-09-T03.

**Complexity:** L

---

### EPIC-09-T05 · Public web form adapter and rate-limited public endpoint

**Description:**
Implement `apps/api/src/modules/ingestion/adapters/public-form.ts` taking a sanitised public-form payload (limited subset of `LoanCase` fields: loan amount, purpose, contact email, contact name) and returning a `CanonicalIntake` for a `draft` loan case awaiting broker claim. Implement `POST /v1/public/intake` calling this adapter — public, unauthenticated, CAPTCHA-gated (turnstile or hcaptcha; choice in ADR), rate-limited (EPIC-05-T04). Successful submission creates a draft case and emails the broker org (best-effort, no transactional guarantee).

**Acceptance Criteria:**

- [ ] `POST /v1/public/intake` without a valid CAPTCHA token returns 403 with `error.code = "CAPTCHA_FAILED"`.
- [ ] `POST /v1/public/intake` with valid CAPTCHA and valid payload returns 201 with `{ caseId }` (no other case details exposed).
- [ ] Submitting 21 times within one minute from the same IP triggers rate limit (429).
- [ ] Created cases are tagged `channel: public_form` and require broker claim before any further edits.
- [ ] The endpoint is the only one under `/v1/public/*`; no other public endpoints leak past EPIC-05's auth.

**Technical Notes:**
The CAPTCHA secret is server-side env. Public-form fields are a deliberate subset — never expose the full `LoanCase` schema as a public form, to avoid leaking field semantics.

**Dependencies:** EPIC-09-T01, EPIC-05-T04.

**Complexity:** M

---

### EPIC-09-T06 · Connector adapter contract and reference mock

**Description:**
Define `IConnector` interface in `apps/api/src/modules/ingestion/adapters/connector.ts`: `connectorId: string`, `fetch(since: Date): AsyncIterable<RawPayload>`, `parsePayload(raw: RawPayload, context): CanonicalIntake`. Implement a `MockConnector` used in tests that yields scripted payloads on demand. Real connectors register via the container at boot. A periodic job (cron) iterates registered connectors and pulls new payloads.

**Acceptance Criteria:**

- [ ] `IConnector` is a TypeScript interface with all three members typed.
- [ ] `MockConnector` is usable in unit and integration tests to drive deterministic ingestion scenarios.
- [ ] Registering two connectors with the same `connectorId` throws at boot with `DuplicateConnectorError`.
- [ ] The periodic job (every 5 min by default) calls `fetch(lastRunAt)` on each connector and pipes results into the adapter pipeline.
- [ ] Connector failures do not block other connectors — verified by a test with one failing and one succeeding.

**Technical Notes:**
Each connector tracks its own `lastRunAt` per the cron job's state. A connector may be paused via an admin endpoint (not implemented in this EPIC — flagged as TODO for ops tooling later).

**Dependencies:** EPIC-09-T01.

**Complexity:** M

---

### EPIC-09-T07 · Duplicate detection by content hash

**Description:**
Compute a `payloadHash` (SHA-256 over canonicalised JSON) per incoming intake item and a `fingerprint = hash(source, externalId, payloadHash)`. Before writing, check if a row with the same `fingerprint` exists; if yes and payload is unchanged, skip the write (and report it in import results). If the `(source, externalId)` exists but the payload differs, write a new revision linked to the prior. The dedupe table is `ingestion_fingerprints (fingerprint UNIQUE, source, externalId, payloadHash, firstSeenAt, lastSeenAt)`.

**Acceptance Criteria:**

- [ ] Importing the same CSV twice in a row results in zero new canonical rows on the second import — verified.
- [ ] Importing a modified row (same `externalId`, changed amount) results in a new canonical row linked to the prior one (parent id stored).
- [ ] The fingerprint table has a UNIQUE constraint on `fingerprint` and rejects duplicates at the DB layer.
- [ ] `payloadHash` is order-independent (canonicalised JSON keys are sorted before hashing).
- [ ] Coverage on the dedupe path ≥ 95 %.

**Technical Notes:**
Canonicalised JSON: keys sorted, no whitespace, `bigint` serialised as decimal string. Use `crypto.createHash("sha256")` from Node core.

**Dependencies:** EPIC-09-T04.

**Complexity:** M

---

### EPIC-09-T08 · Import results endpoint

**Description:**
Implement `GET /v1/ingestion/imports/:id` returning `{ id, status, totalRows, acceptedRows, rejectedRows, deduplicatedRows, startedAt, finishedAt, errors: IngestionError[] }`. `errors` is paginated (cursor) for large imports. Caller authorisation: own-org imports only, unless `platform_admin`.

**Acceptance Criteria:**

- [ ] Endpoint returns 200 with the import status and counts.
- [ ] `errors` is paginated; first 100 errors returned on the default cursor, link to next.
- [ ] Calling from a different org returns 404 (not 403, to prevent existence enumeration).
- [ ] While the import is `processing`, counts reflect rows seen so far (eventual consistency acceptable, max 5 s lag).
- [ ] Errors expose row number, source value, and a plain-English reason — no internal stack trace.

**Technical Notes:**
Stream-friendly counts: the worker writes counts to the import row periodically (every 100 rows) rather than only at end.

**Dependencies:** EPIC-09-T04.

**Complexity:** S

---

### EPIC-09-T09 · Ingestion integration tests across all channels

**Description:**
Author cross-channel integration tests covering: valid CSV import (loan cases), valid CSV import (lender products), invalid CSV produces structured errors, duplicate CSV import skips unchanged rows, modified CSV produces revision, mapping template applied correctly, mapping template change mid-import does not affect the running import, public-form CAPTCHA failure rejected, public-form valid submission creates `channel: public_form` draft, connector mock yields and processes scripted payloads, periodic job orchestrates multiple connectors.

**Acceptance Criteria:**

- [ ] Each scenario is a named test in `apps/api/test/ingestion.integration.test.ts`.
- [ ] All tests pass against Testcontainers Postgres.
- [ ] Suite runs in under 60 s on CI.
- [ ] Coverage on `modules/ingestion/` ≥ 90 % with 100 % on transform functions.

**Technical Notes:**
Use the `MockConnector` from T06 to drive connector tests deterministically.

**Dependencies:** EPIC-09-T05, EPIC-09-T06, EPIC-09-T07, EPIC-09-T08.

**Complexity:** M
