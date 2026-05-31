# EPIC-03 — Backend Architecture, Database, and Composition Root

**Goal:** Lay down the modular monolith, the PostgreSQL schema, and the dependency-injection root so that every backend EPIC after this one drops modules into a known structure.

**Depends on:** EPIC-01, EPIC-02.

**Deliverables:**

- Hexagonal folder structure under `apps/api/src/`.
- Fastify HTTP server bootstrapped with structured logging and correlation ids.
- Prisma schema and initial migration covering every canonical table.
- Repository base + transaction scoping via `AsyncLocalStorage`.
- Composition root wiring modules as singletons or per-request scopes.
- Error envelope translation.
- Testcontainers-based integration test harness.
- `/healthz` and `/readyz` endpoints.

---

## Tasks

### EPIC-03-T01 · Hexagonal folder structure and module skeleton

**Description:**
Create the folder layout under `apps/api/src/`: `modules/<name>/{domain,application,infrastructure,interface}`, `composition/`, `framework/`, `shared/`. Add `modules/_template/` as a documented sample showing how every module is laid out: `domain/` contains pure entities and use-cases (no I/O), `application/` contains use-cases that orchestrate repositories and services, `infrastructure/` contains Prisma repositories and external adapters, `interface/` contains Fastify route handlers. Add an ESLint rule that prevents `domain/` files from importing anything outside `domain/` or `@ledgerarc/contracts`/`@ledgerarc/domain`.

**Acceptance Criteria:**

- [ ] Every module subfolder exists and contains an `index.ts` re-exporting its public surface.
- [ ] An import in `modules/<x>/domain/` of any Prisma symbol fails `pnpm lint` via `import/no-restricted-paths`.
- [ ] An import in `modules/<x>/domain/` of any Fastify symbol fails `pnpm lint`.
- [ ] An import from one module's `infrastructure/` into another module's `domain/` fails `pnpm lint`.
- [ ] A documentation comment at the top of `modules/_template/README.md` describes the four layers in under 200 words.

**Technical Notes:**
The dependency rule (CLAUDE.md Section 5) is enforced by the linter, not by convention alone. Every new backend module must follow this structure.

**Dependencies:** EPIC-01-T03.

**Complexity:** S

---

### EPIC-03-T02 · Fastify bootstrap, structured logging, correlation ids

**Description:**
Implement `apps/api/src/framework/server.ts` that builds and starts the Fastify instance. Configure: `pino` JSON logger with `request-id` propagation, `@fastify/sensible` for HTTP error helpers, request lifecycle hooks that log start/finish with method, path, status, duration, user id (when authenticated, set in EPIC-05), org id, correlation id. Correlation id comes from the `X-Correlation-Id` header if present and valid UUID, otherwise generated. Every log line emitted during request handling includes the correlation id automatically via `AsyncLocalStorage` context.

**Acceptance Criteria:**

- [ ] Sending a request without `X-Correlation-Id` produces a log line containing a generated UUID v4 as `correlationId`.
- [ ] Sending a request with `X-Correlation-Id: abc-123` produces log lines tagged with `abc-123` and the response carries the same header back.
- [ ] Invalid `X-Correlation-Id` (not a UUID, > 64 chars) is replaced by a fresh one and a warning is logged.
- [ ] A log line emitted from inside a service called by a route includes the same `correlationId` without the service being passed any explicit argument.
- [ ] The logger writes JSON to stdout in production mode and pretty output in dev mode (gated by `NODE_ENV`).

**Technical Notes:**
Use `pino-http` for request logging. Use `AsyncLocalStorage` to propagate the correlation context; do not thread it through every function signature.

**Dependencies:** EPIC-03-T01.

**Complexity:** M

---

### EPIC-03-T03 · Prisma schema for every canonical table

**Description:**
Define `apps/api/prisma/schema.prisma` with the full canonical schema. Tables: `organisations`, `users`, `user_roles`, `loan_cases`, `loan_case_documents`, `loan_case_consents`, `lender_products`, `lender_product_criteria_versions`, `match_runs`, `match_results`, `commission_ledger`, `audit_events`, `analytics_events`, `algorithm_versions`, `scoring_weight_versions`, `eligibility_rule_versions`, `ingestion_imports`, `ingestion_errors`, `ingestion_mapping_templates`, `completion_evidence`. Every row has `id (uuid)`, `created_at (timestamptz default now)`; mutable rows also have `updated_at` with a trigger maintained by `prisma-extension-update-at` or a migration-level trigger. Money columns are `BigInt`. Variable-shape data (criteria, score components, rejection reasons, reason payloads) are `Json`. Append-only tables (`commission_ledger`, `audit_events`, `analytics_events`, `loan_case_consents`, criteria versions, weight versions, rule versions) omit `updated_at` and acquire a `BEFORE UPDATE OR DELETE` trigger that raises an exception.

**Acceptance Criteria:**

- [ ] `pnpm prisma validate` exits 0.
- [ ] Every table listed above exists as a Prisma model with the fields declared in `EPICS.md` and EPIC-02.
- [ ] Every monetary column has type `BigInt` in Prisma and `BIGINT NOT NULL` in the generated migration.
- [ ] Every append-only table has a trigger that prevents `UPDATE` and `DELETE` — verified by an integration test attempting both and expecting a Postgres exception.
- [ ] Foreign keys are explicit (no implicit relations) and every FK has an index.
- [ ] Indexes exist on (a) `loan_cases.org_id, loan_cases.status`, (b) `lender_products.lender_org_id, status`, (c) `match_results.case_id, rank`, (d) `audit_events.subject_type, subject_id, created_at`, (e) `commission_ledger.loan_case_id, completion_evidence_id` (UNIQUE).

**Technical Notes:**
Variable-shape JSON columns are `Json` in Prisma but the runtime shape is enforced by the Zod schemas from EPIC-02 in the repository layer. The DB does not validate JSON contents.

**Dependencies:** EPIC-02-T09.

**Complexity:** L

---

### EPIC-03-T04 · Initial migration and dockerised Postgres

**Description:**
Generate the initial migration `0001_init` via `prisma migrate dev`. Add `docker-compose.yml` at the repo root with a Postgres 16 service exposing port 5432, named volume for data, and an `app` user with a generated password loaded from `.env`. Add scripts `pnpm db:up`, `pnpm db:down`, `pnpm db:reset`, `pnpm db:migrate`, `pnpm db:studio`. The initial migration must include the append-only triggers from T03 — written as raw SQL appended to the Prisma-generated SQL file. Add `.env.example` declaring `DATABASE_URL`, `DIRECT_DATABASE_URL` (for migrations), `POSTGRES_PASSWORD`.

**Acceptance Criteria:**

- [ ] `pnpm db:up` starts Postgres in < 10 s on a typical laptop.
- [ ] `pnpm db:migrate` applies `0001_init` and produces no diff against the schema.
- [ ] Inserting a row into `commission_ledger` then attempting `UPDATE` on it returns a Postgres error referencing the append-only trigger.
- [ ] Attempting `DELETE` on `audit_events` returns the same class of error.
- [ ] `pnpm db:reset` drops and re-applies migrations and leaves the DB schema identical to a fresh `db:up && db:migrate`.
- [ ] `.env.example` documents every required variable; the app refuses to start if `DATABASE_URL` is absent.

**Technical Notes:**
The append-only triggers are SQL-only and Prisma does not understand them, so future migrations must reapply them when relevant. Add a CI check that grep-confirms the trigger SQL exists in the latest migration that touches append-only tables.

**Dependencies:** EPIC-03-T03.

**Complexity:** M

---

### EPIC-03-T05 · Repository base and transaction scoping

**Description:**
Implement `apps/api/src/shared/repository/` providing: (a) a `BaseRepository<T>` exposing `findById`, `findMany`, `create`, `update`, `delete` (the latter two throw on append-only tables based on a `mode: "append-only"` flag), (b) a `withinTransaction<T>(fn: () => Promise<T>): Promise<T>` helper that uses `AsyncLocalStorage` to expose the current Prisma transaction client to repositories called inside it, (c) automatic rollback on thrown errors. Every concrete repository extends `BaseRepository` and uses the ALS-provided client when present.

**Acceptance Criteria:**

- [ ] Calling a repository method outside any transaction uses the default Prisma client.
- [ ] Calling the same repository method inside `withinTransaction(fn)` uses the transaction client — verified by an integration test that aborts mid-transaction and confirms no rows were written.
- [ ] `withinTransaction` nested inside another `withinTransaction` reuses the outer transaction (no savepoints by default).
- [ ] An `update` call on a repository configured `mode: "append-only"` throws a typed `AppendOnlyViolationError` synchronously before touching the DB.
- [ ] Integration test: two parallel `withinTransaction` blocks each writing to `loan_cases` do not see each other's writes until commit.

**Technical Notes:**
Use Prisma's `$transaction(fn)` interactive form. Store the transactional client in `AsyncLocalStorage`. Document that long-running async work (HTTP calls) inside `withinTransaction` is forbidden.

**Dependencies:** EPIC-03-T04.

**Complexity:** M

---

### EPIC-03-T06 · Composition root and dependency container

**Description:**
Implement `apps/api/src/composition/container.ts`. The container is a single object built at process start that holds the wired graph: Prisma client, every repository, every application service, every use-case. It is constructed once and injected into the Fastify instance via decoration (`app.decorate("container", container)`). Route handlers read services from the container — no service constructs its own dependencies. Provide a `buildContainer(deps)` function that accepts overrides for tests (mock repositories, stub clocks, fake clients).

**Acceptance Criteria:**

- [ ] `buildContainer()` returns an object whose keys correspond to registered services with TypeScript types — accessing a missing key fails at compile time.
- [ ] Calling `buildContainer({ clock: fakeClock })` returns a container where every service that depends on `clock` uses the fake one — verified by a test that advances the fake clock and asserts a service's behaviour changes.
- [ ] No `new` keyword for service or repository construction appears in any `interface/` file.
- [ ] An integration test confirms the wired graph starts a real Fastify server in < 500 ms.
- [ ] Cycle detection: a circular dependency between two services causes `buildContainer()` to throw at startup with a clear message listing the cycle.

**Technical Notes:**
Prefer manual wiring over a DI framework. The container is a plain object with explicit types. If the graph grows, factor it into per-module sub-builders called from the root.

**Dependencies:** EPIC-03-T05.

**Complexity:** M

---

### EPIC-03-T07 · Canonical error envelope translation

**Description:**
Implement `apps/api/src/framework/error-envelope.ts` translating thrown domain errors into HTTP responses with the canonical shape `{ error: { code: string, message: string, details?: object }, meta: { correlationId } }`. Map: `ValidationError → 422`, `NotFoundError → 404`, `ConflictError → 409`, `UnauthorizedError → 401`, `ForbiddenError → 403`, `IdempotencyReplayError → 200 with original response`, `DomainError (base) → 400`, anything else → 500 with the message redacted in production and stack logged.

**Acceptance Criteria:**

- [ ] A route throwing `NotFoundError("loan case", id)` returns HTTP 404 with body `{ error: { code: "NOT_FOUND", message: "loan case <id> not found" }, meta: { correlationId } }`.
- [ ] A route throwing `ValidationError(zodError)` returns HTTP 422 with `error.details.fieldErrors` containing each path → message from the Zod issue tree.
- [ ] A route throwing a non-domain error returns HTTP 500 with `error.message === "Internal server error"` in production mode; the original error and stack are logged at level `error`.
- [ ] Every response body, success or error, includes `meta.correlationId` matching the request's correlation id.
- [ ] Integration test: parsing a non-UUID id returns 422 with the path on the offending field, not 500.

**Technical Notes:**
Errors thrown deep inside the call stack bubble to the Fastify error handler. Domain errors all extend a single `DomainError` class so the handler can branch on `instanceof`.

**Dependencies:** EPIC-03-T02, EPIC-03-T06.

**Complexity:** M

---

### EPIC-03-T08 · Testcontainers integration test harness

**Description:**
Set up `apps/api/test/helpers/test-db.ts` using Testcontainers to spin up a real Postgres for each integration test file. Provide `setupTestDb()` that: starts a container, runs Prisma migrations, returns a Prisma client bound to the container. Provide `withCleanDb(fn)` that truncates every table between tests in the correct order (respecting FKs). Provide fixture builders (test data factories) for the most common entities (`makeOrganisation`, `makeLoanCase`, `makeLenderProduct`) returning Zod-valid instances. Document that every backend integration test uses this harness — mocks are forbidden for the database layer.

**Acceptance Criteria:**

- [ ] A sample integration test starts the container, writes a row, reads it back, and tears down — total time < 5 s on a typical laptop.
- [ ] `withCleanDb` truncates every table; a test that wrote rows in test 1 sees zero rows at the start of test 2.
- [ ] `makeLoanCase()` returns an object that `LoanCaseSchema.parse` accepts without modification.
- [ ] Calling `makeLoanCase({ status: "completed" })` overrides the default `draft` and parses successfully.
- [ ] CI runs all integration tests against the same Postgres image version as `docker-compose.yml`.

**Technical Notes:**
Run Testcontainers with `reuse: true` in dev to avoid container churn. Use a single container per test file, not per test. Prefer truncation over container recreation between tests for speed.

**Dependencies:** EPIC-03-T04, EPIC-03-T06.

**Complexity:** M

---

### EPIC-03-T09 · Health and readiness endpoints

**Description:**
Implement `/healthz` (liveness) returning HTTP 200 if the process is up. Implement `/readyz` (readiness) returning HTTP 200 only if (a) the DB connection succeeds within 500 ms via `SELECT 1`, (b) Prisma `_prisma_migrations` table reports the latest migration as applied, (c) every container-registered service self-reports healthy via an optional `checkHealth()` method. Both endpoints bypass authentication. The readiness check times out at 1 s and returns 503 on any failure with a JSON body describing which sub-check failed.

**Acceptance Criteria:**

- [ ] `GET /healthz` returns 200 with body `{ status: "ok" }` while the DB is down.
- [ ] `GET /readyz` returns 503 with body `{ status: "not_ready", checks: { db: "failed: connection refused" } }` while the DB is down.
- [ ] `GET /readyz` returns 200 once the DB is reachable and migrations are at head.
- [ ] If a pending migration exists, `GET /readyz` returns 503 with `checks.migrations: "behind"`.
- [ ] Neither endpoint is logged at INFO to reduce log noise; both are logged at DEBUG.
- [ ] Neither endpoint requires authentication — verified by sending no `Authorization` header and receiving the same response.

**Technical Notes:**
Kubernetes-style: `healthz` is dumb and cheap, `readyz` is the gate for traffic. Do not put DB checks in `healthz` — a flaky DB must not cause pod restarts.

**Dependencies:** EPIC-03-T05, EPIC-03-T06.

**Complexity:** S
