# EPIC-05 — Authentication, Authorisation, and API Security Baseline

**Goal:** Make every API call authenticated and authorised, and make every secret externalised, before any business endpoint exists.

**Depends on:** EPIC-03.

**Deliverables:**

- OIDC integration issuing access tokens with `sub`, `org_id`, `roles[]`, `subscription_tier`.
- Fastify JWT verification plugin.
- Role model in DB and policy-based authorisation middleware.
- Rate limiting per route group.
- Zod request validation middleware.
- Idempotency-key middleware.
- Env config validated by Zod at boot.
- Audit hook on auth events.
- Integration test suite covering happy and unhappy paths.

---

## Tasks

### EPIC-05-T01 · OIDC provider integration and JWT verification plugin

**Description:**
Integrate with an OIDC provider (Auth0 or self-hosted Keycloak — choice recorded in `docs/adr/0001-identity-provider.md`). Implement a Fastify plugin `apps/api/src/framework/auth/jwt.ts` that downloads the provider's JWKS at boot (cached with TTL), verifies the access-token signature, audience (`AUTH_AUDIENCE` env var), issuer (`AUTH_ISSUER`), and expiry on every request. The decoded claims are attached to `request.auth = { userId, orgId, roles, subscriptionTier }`. Requests to `/healthz`, `/readyz`, `/v1/public/*` are exempt. Missing or invalid tokens result in `UnauthorizedError` mapped to HTTP 401 by EPIC-03-T07.

**Acceptance Criteria:**

- [ ] A request to `/v1/loan-cases` with no `Authorization` header returns 401 with `error.code = "UNAUTHENTICATED"`.
- [ ] A request with `Authorization: Bearer <expired-token>` returns 401 with `error.code = "TOKEN_EXPIRED"`.
- [ ] A request with `Authorization: Bearer <token-from-wrong-issuer>` returns 401.
- [ ] A request to `/healthz` with no token returns 200.
- [ ] A valid token attaches `request.auth.userId`, `orgId`, `roles`, `subscriptionTier` accessible inside a route handler — verified by integration test.
- [ ] JWKS is fetched once at boot and cached; a second incoming request does not hit the JWKS endpoint (verified by mocking the HTTP client).

**Technical Notes:**
Use `@fastify/jwt` or `jose` directly. Cache JWKS for the duration declared in the JWKS response (default 24 h). Rotate keys without downtime.

**Dependencies:** EPIC-03-T07.

**Complexity:** M

---

### EPIC-05-T02 · Role model and `user_roles` table

**Description:**
Persist the role model. Roles are: `broker`, `lender_user`, `lender_admin`, `platform_admin`, `auditor`. The Prisma schema already declares `user_roles` (EPIC-03-T03) — this task populates it with role assignment endpoints (admin-only) and ensures every user has at least one role (DB constraint and application check). On every login, the JWT's `roles` claim is reconciled against the DB; mismatches are logged as `auth.permission_drift` audit events but the DB is treated as authoritative for the duration of the request.

**Acceptance Criteria:**

- [ ] `user_roles` row insert with a role not in the enum is rejected by Postgres CHECK constraint.
- [ ] A user with zero `user_roles` rows cannot pass authorisation — every protected endpoint returns 403.
- [ ] A login whose JWT roles disagree with DB roles emits an `auth.permission_drift` audit event with both sets in the payload.
- [ ] DB is authoritative — a route guarded by `role: "broker"` accepts a user whose DB row has `broker` even if the JWT claim omits it (and emits the drift event).
- [ ] Removing the last role from a user via `DELETE /v1/users/:id/roles/:role` is rejected with HTTP 409 and `error.code = "USER_MUST_HAVE_ROLE"`.

**Technical Notes:**
JWTs are short-lived (≤ 1 hour). DB roles change at admin command. Trusting DB over JWT prevents stale-token role escalation/de-escalation issues.

**Dependencies:** EPIC-05-T01.

**Complexity:** M

---

### EPIC-05-T03 · Policy-based authorisation middleware

**Description:**
Implement `apps/api/src/framework/auth/policy.ts` exposing `requirePolicy(policy)` as a Fastify pre-handler. Each policy is `{ roles: Role[], resourcePolicy?: (ctx) => Promise<boolean | DenyReason> }`. The middleware: (a) verifies `request.auth.roles` includes at least one allowed role, (b) if a `resourcePolicy` is declared, executes it with the parsed request and the container's services, (c) on failure emits an `auth.permission_denied` audit event and throws `ForbiddenError(denyReason)`. Common policies (`canViewLoanCase`, `canEditLenderProduct`, `canRecordCompletion`) live in `apps/api/src/shared/policies/` and are reused across routes.

**Acceptance Criteria:**

- [ ] A route declared `requirePolicy({ roles: ["broker"] })` returns 403 for a `lender_user` caller and 200 for a `broker`.
- [ ] A route with `resourcePolicy: canViewLoanCase` returns 403 when called by a broker from a different org for that loan case, with `error.code = "FORBIDDEN_RESOURCE"`.
- [ ] Every 403 from this middleware emits a single `auth.permission_denied` audit event with `actorId`, `subjectType`, `subjectId`, `policyName` in `reasonPayload`.
- [ ] The middleware does not log the user's token or any sensitive header at INFO level.
- [ ] An integration test exercises both the role check and the resource policy and confirms exactly one audit event per denial.

**Technical Notes:**
Policies are pure functions that take request context and return a decision. They do not perform writes. They consult the container's repositories for resource lookups.

**Dependencies:** EPIC-05-T02.

**Complexity:** M

---

### EPIC-05-T04 · Rate limiting per route group

**Description:**
Use `@fastify/rate-limit` to apply per-route-group caps. Defaults: authenticated write endpoints 60 req/min/user, authenticated read endpoints 600 req/min/user, public endpoints under `/v1/public/*` 20 req/min/IP, the ingestion CSV upload endpoint 5 req/min/user. Limits are configured via env (`RATE_LIMIT_*`) so production can tune without code changes. The store is in-memory in dev and Redis in production (env-driven). On limit exceeded, return HTTP 429 with `Retry-After` header and `error.code = "RATE_LIMITED"`.

**Acceptance Criteria:**

- [ ] Sending 61 write requests within one minute as the same user produces one 429 on the 61st — verified by an integration test.
- [ ] The 429 response includes a `Retry-After` header with seconds remaining.
- [ ] Public endpoint rate limit is keyed by IP (verified by sending requests from two distinct simulated IPs and seeing independent counters).
- [ ] Rate limit configuration loads from env at boot — changing `RATE_LIMIT_WRITE` and restarting the server produces the new behaviour.
- [ ] Redis store is used in production when `REDIS_URL` is set; in-memory otherwise — verified by integration test asserting Redis keys when configured.

**Technical Notes:**
Redis store is required for horizontal scaling — in-memory limiters do not share state across replicas. Document this in `docs/runbooks/deploy.md`.

**Dependencies:** EPIC-05-T01.

**Complexity:** M

---

### EPIC-05-T05 · Zod request validation middleware

**Description:**
Implement `apps/api/src/framework/validation.ts` exposing `validate({ body?, query?, params? })` as a Fastify pre-handler that parses each part of the request against the supplied Zod schema, attaches the typed parsed values to `request.validated`, and throws `ValidationError(zodError)` on any failure (handled by EPIC-03-T07 → HTTP 422). All schemas come from `@ledgerarc/contracts`. Routes never trust unvalidated input.

**Acceptance Criteria:**

- [ ] A route declared `validate({ body: LoanCaseCreateSchema })` receiving an invalid body returns 422 with `error.details.fieldErrors` listing each invalid path.
- [ ] After validation, `request.validated.body` is typed `LoanCaseCreate` — accessing a missing key is a compile error.
- [ ] Coercion is disabled (`z.string()` does not accept a number) so callers cannot exploit lax parsing.
- [ ] A route that omits the `validate` middleware where it expects a body fails an ESLint rule (a custom rule or a code-review checklist item) — verified by adding the rule and a violating test fixture.
- [ ] Performance: validating a typical 5 KB JSON body takes < 1 ms — measured by benchmark.

**Technical Notes:**
Coercion is forbidden because it masks bugs (`"true"` becoming `true`, etc.). Senders must serialise correctly. `bigint` fields accept JSON strings via a contracts-level transform and emit `bigint`.

**Dependencies:** EPIC-03-T07.

**Complexity:** S

---

### EPIC-05-T06 · Idempotency-key middleware for write endpoints

**Description:**
Implement `apps/api/src/framework/idempotency.ts`. Every `POST`, `PUT`, `PATCH` route can opt in via `idempotent: true` in its config. On request, the middleware reads the `Idempotency-Key` header (required; reject 400 if missing on opt-in routes). It hashes (key, userId, route, requestBodyHash) and looks up an `idempotency_records` table (`{ id, key_hash, response_status, response_body, created_at }`). If a record exists within 24 h, return the stored response without invoking the handler. Otherwise, run the handler and store its result in a single transaction. The table has a unique constraint on (key_hash) and rows expire after 24 h via a periodic cleanup job.

**Acceptance Criteria:**

- [ ] A `POST /v1/loan-cases` request without `Idempotency-Key` returns 400 with `error.code = "IDEMPOTENCY_KEY_REQUIRED"`.
- [ ] Two `POST /v1/loan-cases` requests with the same `Idempotency-Key`, same body, same user return the same response body and status; only one row is created in the underlying table — verified by integration test.
- [ ] Two requests with the same `Idempotency-Key` but different bodies return HTTP 409 with `error.code = "IDEMPOTENCY_KEY_MISMATCH"`.
- [ ] After 24 h the same `Idempotency-Key` is reusable — verified by manipulating the record's `created_at`.
- [ ] Idempotency records are not stored for failed responses (4xx/5xx) — verified by integration test.

**Technical Notes:**
Store the response body bytes-for-bytes to guarantee replay parity. Cap stored body size at 64 KB; larger responses are stored as a content hash only and the replay reconstructs the response from durable state.

**Dependencies:** EPIC-05-T01.

**Complexity:** M

---

### EPIC-05-T07 · Environment configuration loader with Zod validation

**Description:**
Implement `apps/api/src/shared/config/env.ts` that reads `process.env` once at boot and validates it against a Zod schema declaring every required and optional variable with type and default. Required vars include `DATABASE_URL`, `DIRECT_DATABASE_URL`, `AUTH_AUDIENCE`, `AUTH_ISSUER`, `AUTH_JWKS_URI`, `LOG_LEVEL`, `NODE_ENV`. Optional include `REDIS_URL`, `RATE_LIMIT_*`, `OTEL_EXPORTER_OTLP_ENDPOINT`. The validated config is exported as a frozen object. The process refuses to start (exit code 1, error logged to stderr) if validation fails. `.env.example` is updated in lock-step.

**Acceptance Criteria:**

- [ ] Starting the API with `DATABASE_URL` unset exits with code 1 and stderr contains `"DATABASE_URL is required"`.
- [ ] `config.DATABASE_URL` is typed `string` at compile time — `config.dbUrl` is a compile error.
- [ ] `.env.example` declares every required and optional variable from the Zod schema — a CI check confirms parity (no env var in code that is missing from `.env.example`).
- [ ] The config object is frozen — `config.LOG_LEVEL = "warn"` throws in strict mode.
- [ ] Sensitive env values (`AUTH_CLIENT_SECRET`, DB passwords) are not logged at any level — verified by grepping log output for the values.

**Technical Notes:**
Read env once at boot. Pass the config object through the container. Do not consult `process.env` anywhere outside this file.

**Dependencies:** EPIC-03-T02.

**Complexity:** S

---

### EPIC-05-T08 · Auth audit events

**Description:**
Emit audit events for every authentication-related action. Event types: `auth.login` (on successful first request with a fresh token), `auth.token_invalid` (on signature/issuer/audience failure), `auth.token_expired`, `auth.permission_denied` (from T03), `auth.role_granted`, `auth.role_revoked`, `auth.permission_drift` (from T02). Recorder calls `AuditRecorder.record` (EPIC-15-T02 but stubbed here with a temporary direct-write implementation that EPIC-15 replaces). Reason payloads conform to `AuditEventSchema` (EPIC-02-T07).

**Acceptance Criteria:**

- [ ] A successful login produces one `auth.login` event with `actorId`, `actorOrgId`, `correlationId` in fields, no token or password in payload.
- [ ] An expired token produces one `auth.token_expired` event with the token's `jti` claim (not the raw token) in payload.
- [ ] Role grant via `POST /v1/users/:id/roles` produces one `auth.role_granted` event with the granting admin's `userId` as `actorId` and the target user as `subjectId`.
- [ ] No audit event ever contains a plaintext token, password, or secret — verified by a recorder-level test asserting no value in the reason payload matches the patterns `eyJ...` (JWT) or `password|secret`.
- [ ] Audit events appear in the DB within the same transaction as the action that produced them (where applicable) — verified by transaction rollback test.

**Technical Notes:**
The recorder writes to `audit_events`. The append-only trigger (EPIC-03-T04) prevents any later mutation. EPIC-15 replaces the temporary implementation with the full recorder service.

**Dependencies:** EPIC-05-T02, EPIC-05-T03.

**Complexity:** S

---

### EPIC-05-T09 · Auth integration test suite

**Description:**
Author the cross-cutting integration test suite covering: unauthenticated request rejected, expired token rejected, wrong-issuer token rejected, valid-token-wrong-role rejected with 403, valid token correct role accepted, idempotency replay returns stored response, idempotency mismatch returns 409, rate limit triggers 429 after the configured threshold, validation failure returns 422 with field paths, permission-denied event emitted exactly once per 403, drift event emitted when JWT and DB roles disagree. Suite runs against the Testcontainers harness (EPIC-03-T08).

**Acceptance Criteria:**

- [ ] Every scenario above has a named test in `apps/api/test/auth.integration.test.ts`.
- [ ] All tests pass against a fresh DB via `pnpm test`.
- [ ] Each test asserts both the HTTP response and the audit event row in DB.
- [ ] Coverage report shows ≥ 95 % branch coverage on the auth, policy, rate-limit, validation, and idempotency middleware files.
- [ ] Suite runs in under 30 s on CI.

**Technical Notes:**
Token signing in tests uses a test-only JWKS endpoint hosted by Vitest as a mocked HTTP server. Real Auth0/Keycloak is not required for these tests.

**Dependencies:** EPIC-05-T01, EPIC-05-T02, EPIC-05-T03, EPIC-05-T04, EPIC-05-T05, EPIC-05-T06, EPIC-05-T08.

**Complexity:** M
