# EPIC-06 — Organisations, Users, and Roles Resource Module

**Goal:** Manage broker firms, lender firms, platform staff, and the users inside them with verification, status, and role assignment.

**Depends on:** EPIC-05.

**Deliverables:**

- `organisations` CRUD endpoints with verification, channel, tier, agreement fields.
- `users` CRUD endpoints scoped by caller's org.
- Role assignment/revocation with audit events.
- Organisation status state machine.
- Repository + integration tests.
- Admin Source Management screen.
- E2E test covering verify → tier → suspend.

---

## Tasks

### EPIC-06-T01 · Organisations CRUD endpoints

**Description:**
Implement `apps/api/src/modules/organisations/` exposing `GET /v1/organisations` (list with cursor pagination + filters by type/status/channel/tier), `GET /v1/organisations/:id`, `POST /v1/organisations`, `PATCH /v1/organisations/:id` (partial update), `POST /v1/organisations/:id/verify`, `POST /v1/organisations/:id/suspend`, `POST /v1/organisations/:id/reinstate`. Required fields: `name`, `type`, `country`. Other fields: `verificationStatus`, `channel`, `subscriptionTier`, `commercialRoute`, `agreementReferenceId`, `status`. List endpoints scope results to the caller's org unless caller is `platform_admin`. Validation via the contracts package. Every write emits an `audit_event`.

**Acceptance Criteria:**

- [ ] `GET /v1/organisations` as a `broker` returns only orgs that the caller's org has a relationship with (own org + matched lenders); as a `platform_admin` returns all orgs.
- [ ] `POST /v1/organisations` with missing `name` returns 422 with path `["name"]`.
- [ ] `POST /v1/organisations/:id/verify` from a non-admin returns 403; from a `platform_admin` transitions `verificationStatus` from `pending` to `verified` and emits one `org.verified` audit event.
- [ ] `GET /v1/organisations` cursor pagination is stable — re-requesting the same cursor returns the same rows in the same order even after a new org is inserted at the head.
- [ ] Updates use optimistic concurrency via an `updatedAt` if-match check — sending a stale `updatedAt` returns 409 with `error.code = "STALE_RESOURCE"`.

**Technical Notes:**
Cursor pagination uses `(createdAt, id)` as the cursor tuple — never `OFFSET`. Soft-delete is not used; suspension is a status transition.

**Dependencies:** EPIC-05-T09.

**Complexity:** M

---

### EPIC-06-T02 · Organisation status state machine

**Description:**
Implement the org status state machine in `apps/api/src/modules/organisations/domain/status-machine.ts`. Allowed transitions: `pending → verified`, `pending → rejected`, `verified → suspended`, `suspended → verified` (= reinstated), `verified → archived` (terminal). The function `transitionOrgStatus(current, next): Result<Status, ConflictError>` is pure and exhaustive. Each org write endpoint that changes status calls this function and returns 409 with `error.code = "INVALID_STATUS_TRANSITION"` on rejection.

**Acceptance Criteria:**

- [ ] `transitionOrgStatus("pending", "verified")` returns `verified`.
- [ ] `transitionOrgStatus("verified", "pending")` returns a typed `InvalidTransitionError` with `from`, `to`, and a list of valid `next` values.
- [ ] An exhaustive switch over all `(current, next)` pairs without a `default` clause compiles — the state-machine function uses union narrowing.
- [ ] 100 % branch coverage on `transitionOrgStatus` (every accept and reject path).
- [ ] An integration test attempts every illegal transition via the API and asserts 409 every time.

**Technical Notes:**
Pure function; no I/O. The route handler is the only place that combines the transition with a DB write.

**Dependencies:** EPIC-06-T01.

**Complexity:** S

---

### EPIC-06-T03 · Users CRUD endpoints

**Description:**
Implement `apps/api/src/modules/users/` exposing `GET /v1/users` (scoped to caller's org unless `platform_admin`), `GET /v1/users/:id`, `POST /v1/users` (invite — creates user record with pending status; integrates with OIDC provider's user creation API), `PATCH /v1/users/:id`, `DELETE /v1/users/:id` (soft-deactivate). Required fields: `email`, `displayName`, `orgId`. Other: `status` (`invited`, `active`, `deactivated`). Invitation creates an OIDC user and sends an invite email via the provider's API. Deactivation revokes the user's sessions via the OIDC admin API.

**Acceptance Criteria:**

- [ ] `POST /v1/users` with `email` in invalid format returns 422.
- [ ] `POST /v1/users` for an `orgId` the caller does not belong to (and caller is not `platform_admin`) returns 403.
- [ ] Inviting a user with an email already present returns 409 with `error.code = "USER_EXISTS"`.
- [ ] Deactivating a user transitions status to `deactivated`, calls the OIDC provider's revoke-sessions API (mocked in tests), and emits an `auth.role_revoked` event for each of their roles.
- [ ] Listing users as a `lender_admin` returns only users in their own org; cross-org listing returns 403.

**Technical Notes:**
The OIDC admin API is wrapped in an `IIdentityProvider` adapter so tests use a mock. Real implementation talks to Auth0 Management API or Keycloak Admin REST.

**Dependencies:** EPIC-06-T01, EPIC-05-T01.

**Complexity:** M

---

### EPIC-06-T04 · Role assignment and revocation with audit

**Description:**
Implement `POST /v1/users/:id/roles` (body `{ role: Role }`) and `DELETE /v1/users/:id/roles/:role`. Both are restricted to `platform_admin` for cross-org changes and to `lender_admin` for assigning lender roles within their own org. Each writes a `user_roles` row (or removes one), emits an audit event (`auth.role_granted` / `auth.role_revoked`), and rejects the operation with 409 if it would leave a user with zero roles.

**Acceptance Criteria:**

- [ ] Granting `platform_admin` as a `lender_admin` returns 403 with `error.code = "ROLE_GRANT_FORBIDDEN"`.
- [ ] Granting `lender_user` as a `lender_admin` to a user in the same org succeeds and emits `auth.role_granted` with the granting admin as `actorId`.
- [ ] Revoking the last role on a user returns 409 with `error.code = "USER_MUST_HAVE_ROLE"`.
- [ ] Granting a role the user already has is idempotent — no duplicate row, no second audit event.
- [ ] All grants and revokes are visible in `GET /v1/audit/events?subjectId=<user>` (EPIC-15 endpoint) once that EPIC ships.

**Technical Notes:**
Idempotency at the DB level via unique `(user_id, role)` constraint. The audit event is suppressed when the grant is a no-op.

**Dependencies:** EPIC-06-T03, EPIC-05-T08.

**Complexity:** S

---

### EPIC-06-T05 · Repositories and integration tests

**Description:**
Implement `OrganisationRepository` and `UserRepository` (and `UserRoleRepository` as a sub-component) extending the base repository (EPIC-03-T05). Author the integration test suite covering: list with filters, list pagination cursor stability, create-and-read round trip, partial update, status transitions, role grant/revoke, cross-org access denial, optimistic concurrency. Suite runs against the Testcontainers harness.

**Acceptance Criteria:**

- [ ] Every endpoint from T01–T04 has at least one happy-path and one unhappy-path integration test.
- [ ] Coverage on `modules/organisations/` and `modules/users/` is ≥ 90 %.
- [ ] Cursor pagination test inserts 200 orgs, paginates through 4 pages of 50, asserts no duplicates and no missing rows.
- [ ] Optimistic concurrency test: two concurrent updates with the same stale `updatedAt` — one succeeds with 200, the other fails with 409.
- [ ] Cross-org access test: a `lender_user` from org A receives 403 when reading users from org B.

**Technical Notes:**
Use the test data factories from EPIC-03-T08. Tests run in parallel within a file using the truncation helper.

**Dependencies:** EPIC-06-T01, EPIC-06-T02, EPIC-06-T03, EPIC-06-T04.

**Complexity:** M

---

### EPIC-06-T06 · Admin Source Management screen

**Description:**
Implement `apps/web/src/portals/admin/sources/` — a list-detail screen listing all organisations with filters for type/status/channel/tier and a detail drawer for: verification action, agreement reference upload, tier assignment, suspend/reinstate buttons. Built from EPIC-04 primitives. Uses TanStack Query (EPIC-16) for data fetching (placeholder hooks until EPIC-16 lands the typed API client; replace once available).

**Acceptance Criteria:**

- [ ] The list renders 1 000 orgs in < 200 ms via the Table primitive's virtualisation.
- [ ] Filters update the URL query string so deep links restore filtered views.
- [ ] Verify action opens an AlertDialog confirming the transition; confirming calls the API and refreshes the row on success.
- [ ] Suspend action requires a free-text reason captured in a Modal form and stored in the audit event payload.
- [ ] All actions are keyboard-reachable and the screen passes axe with zero violations.
- [ ] Screenshots committed to `apps/web/src/portals/admin/sources/__screenshots__/` for Playwright visual diffing.

**Technical Notes:**
Until EPIC-16's typed API client lands, the screen uses a minimal fetch wrapper that EPIC-16-T05 replaces. Tag the wrapper with `// TODO(EPIC-16-T05): replace with typed client`.

**Dependencies:** EPIC-04-T08, EPIC-06-T01.

**Complexity:** L

---

### EPIC-06-T07 · E2E: admin verifies broker, assigns tier, suspends

**Description:**
Author a Playwright E2E test that drives the Admin Source Management screen through the full lifecycle: sign in as `platform_admin`, find a pending broker org, click Verify, confirm the dialog, see the badge change to Verified, open the detail drawer, assign Tier 2, save, suspend the org with a reason, see the badge change to Suspended, refresh the page, assert state persisted. Runs against a seeded dev API.

**Acceptance Criteria:**

- [ ] The test runs in CI in under 60 s.
- [ ] Test passes consistently 10 times in a row (no flakes).
- [ ] Test fails with a clear screenshot artefact if any step's expected state mismatches.
- [ ] Asserts audit events were recorded (via API call) for verify, tier change, and suspend.
- [ ] Network is recorded as a HAR file uploaded on failure for debugging.

**Technical Notes:**
Use Playwright traces always-on in CI. Use a unique per-run org name to avoid collisions across parallel test runs.

**Dependencies:** EPIC-06-T05, EPIC-06-T06.

**Complexity:** M
