# EPIC-21 — Observability, Deployment, and Production Readiness

**Goal:** The platform runs in production with logging, metrics, tracing, alerting, backups, and a documented release process.

**Depends on:** all prior EPICs.

**Deliverables:**

- Structured JSON logging across the API.
- Prometheus metrics endpoint.
- OpenTelemetry tracing.
- Grafana dashboards committed as JSON.
- Alert rules committed as YAML.
- Dockerfiles + docker-compose.
- Terraform IaC.
- Backup policy with tested restore.
- Deployment runbook + incident runbooks.
- External pen-test report and remediations.
- Production smoke test suite.

---

## Tasks

### EPIC-21-T01 · Structured JSON logging with correlation propagation

**Description:**
Extend the EPIC-03-T02 logger to production quality. Every request emits one summary log line at completion: method, path, status, duration_ms, user_id (nullable), org_id, correlation_id, request_size_bytes, response_size_bytes. Service-level logs emitted during the request automatically inherit correlation_id via ALS. Sensitive headers (`Authorization`, `Cookie`) and sensitive body fields (per a config list) are redacted. Log level configurable via `LOG_LEVEL` env.

**Acceptance Criteria:**

- [ ] A request produces exactly one summary line at INFO with all required fields populated.
- [ ] Headers `Authorization` and `Cookie` appear as `***REDACTED***` in logs — verified by capturing log output.
- [ ] Body fields listed in `SENSITIVE_BODY_FIELDS` config (e.g. `password`, `token`) are redacted.
- [ ] Setting `LOG_LEVEL=warn` suppresses INFO-level summary lines.
- [ ] Log volume budget: < 500 bytes per request line P99.

**Technical Notes:**
Use `pino`'s redaction config. Never log raw request bodies for write endpoints by default — only fields explicitly allow-listed.

**Dependencies:** EPIC-03-T02.

**Complexity:** M

---

### EPIC-21-T02 · Prometheus metrics endpoint

**Description:**
Expose `/metrics` (admin/internal-only auth or network-restricted) emitting Prometheus-format metrics: `http_request_duration_seconds` histogram by route/method/status, `http_requests_total` counter, `db_query_duration_seconds` histogram, `ingestion_errors_total` counter, `commission_ledger_writes_total` counter (with status label), `match_run_duration_seconds` histogram, `match_run_failures_total`, `analytics_flush_failed_total`, `ml_inference_latency_seconds` (if EPIC-20 shipped). Standard process metrics (CPU, memory, GC) emitted via `prom-client` defaults.

**Acceptance Criteria:**

- [ ] `GET /metrics` returns Prometheus text format and contains all required metric names.
- [ ] Metrics include labels documented in `docs/runbooks/metrics.md` — no high-cardinality labels (e.g. raw user id) leak through.
- [ ] Endpoint is reachable only from the metrics-scraping subnet (or requires an internal API key, configurable).
- [ ] Histograms use sensible default buckets (e.g. 0.005 s through 10 s).
- [ ] Coverage on the metrics module ≥ 90 %.

**Technical Notes:**
High-cardinality labels (user id, case id) destroy Prometheus performance. Document the rule and add a CI check rejecting new metrics whose labels are not in the approved list.

**Dependencies:** EPIC-03-T02.

**Complexity:** M

---

### EPIC-21-T03 · OpenTelemetry tracing

**Description:**
Instrument every Fastify route and every Prisma query as OTel spans. Spans carry `correlation_id` as a baggage item. Export traces via OTLP to the configured `OTEL_EXPORTER_OTLP_ENDPOINT`. Sampling: 100 % for errors, 10 % for successful requests (configurable). The container's service entry points are instrumented as child spans.

**Acceptance Criteria:**

- [ ] A request produces a parent HTTP span with Prisma queries as child spans.
- [ ] A failed request produces a sampled span (100 % capture) with `status: ERROR` and exception attributes.
- [ ] Spans include `http.route`, `http.method`, `http.status_code`, `user.id`, `org.id`, `correlation_id`.
- [ ] Successful-request sampling at 10 % observable via OTLP endpoint receiving roughly 10 % of successes in load test.
- [ ] Tracing disabled when `OTEL_EXPORTER_OTLP_ENDPOINT` is unset (no overhead).

**Technical Notes:**
Use `@opentelemetry/auto-instrumentations-node` for the baseline plus a small Fastify-specific instrumentation. Prisma instrumentation is via the official Prisma OTel package.

**Dependencies:** EPIC-03-T02.

**Complexity:** M

---

### EPIC-21-T04 · Grafana dashboards committed as JSON

**Description:**
Author Grafana dashboards under `infra/grafana/dashboards/` as JSON. Dashboards: `api-latency.json` (P50/P95/P99 by route), `match-run-throughput.json` (runs/min, failures, duration distribution), `commission-ledger-health.json` (writes/day, reversals, status distribution), `ingestion-errors.json` (errors by source, top error reasons), `audit-event-volume.json` (events/day by type), `ml-governance.json` (if EPIC-20 shipped). Each dashboard includes a description, the metrics it consumes, and ownership tag.

**Acceptance Criteria:**

- [ ] Each dashboard JSON is valid Grafana 11+ format.
- [ ] Dashboards reference only metrics declared in EPIC-21-T02.
- [ ] Each dashboard has a header text panel explaining what it shows and who owns it.
- [ ] A CI lint job validates all dashboard JSON for required fields.
- [ ] Importing each JSON into a clean Grafana instance produces a working dashboard with mock data sources stubbed.

**Technical Notes:**
Dashboards are committed as JSON because they are part of the system. Out-of-band changes via the Grafana UI must be exported back into the repo or they will be overwritten on next deploy.

**Dependencies:** EPIC-21-T02.

**Complexity:** M

---

### EPIC-21-T05 · Alert rules committed as YAML

**Description:**
Author Prometheus alerting rules under `infra/alerts/` as YAML. Rules: API 5xx rate > 1 % over 5 min, DB connection pool > 90 % saturated for 5 min, match-run failure rate > 1 % over 15 min, commission ledger write failures > 0 over 5 min (page immediately — money-critical), audit event write failures > 0 over 5 min, analytics flush failure sustained > 30 min, ML inference latency P99 > 1 s (if EPIC-20 shipped), readiness probe failure > 2 of last 5. Each rule has severity (`page` or `ticket`), runbook link, and ownership.

**Acceptance Criteria:**

- [ ] All alert YAML files validate against the Prometheus alert rule schema (`promtool check rules`).
- [ ] Each alert has `annotations.runbook` pointing to a runbook in `docs/runbooks/`.
- [ ] Commission ledger write failure alert is severity `page`.
- [ ] CI runs `promtool check rules` on every PR touching `infra/alerts/`.
- [ ] Alert firing in staging triggers the configured PagerDuty / Opsgenie route — manually verified once at setup.

**Technical Notes:**
"Page immediately on commission failure" is the highest-priority alert in the system. Test the route end-to-end before relying on it.

**Dependencies:** EPIC-21-T02.

**Complexity:** M

---

### EPIC-21-T06 · Dockerfiles and docker-compose

**Description:**
Author multi-stage Dockerfiles for `apps/api` and `apps/web`. Stages: builder (installs deps, builds, runs tests), runtime (distroless base, only built artefacts + production deps). Image labels include `git.commit`, `build.timestamp`, `app.version`. Update `docker-compose.yml` to include API, Web, Postgres, Redis (for rate limiter), and a reverse-proxy stub (nginx or Caddy) for local TLS.

**Acceptance Criteria:**

- [ ] `docker build -f apps/api/Dockerfile .` produces an image under 200 MB.
- [ ] No secrets are baked into the image — verified by scanning the image with `dive` or similar and asserting absence of `.env` files.
- [ ] Distroless runtime image has no shell — `docker run --rm <image> sh` exits non-zero.
- [ ] `docker-compose up` brings the full stack to a working state in < 60 s.
- [ ] Smoke test runs against the docker-compose stack and passes.

**Technical Notes:**
Distroless is mandatory for production runtime. Shells in production containers are a CVE vector.

**Dependencies:** EPIC-21-T01.

**Complexity:** L

---

### EPIC-21-T07 · Terraform IaC

**Description:**
Author Terraform under `infra/terraform/` provisioning the production cloud footprint. Modules: VPC + subnets, managed Postgres (with read replica), Redis, container registry, container runtime (Cloud Run or ECS — choice in `docs/adr/0003-runtime-platform.md`), object storage bucket for documents and model artefacts, secrets manager, KMS keys, IAM roles per service. State backend: cloud-hosted with locking.

**Acceptance Criteria:**

- [ ] `terraform plan` against a staging environment completes with no errors and shows the expected resource graph.
- [ ] All secrets resources reference variables; no secret value is in source.
- [ ] All IAM roles follow least privilege — documented in `docs/adr/0004-iam-model.md`.
- [ ] `terraform fmt -check` and `tflint` run in CI on every change to `infra/terraform/`.
- [ ] A destroy/re-create cycle in a sandbox account succeeds with no manual steps.

**Technical Notes:**
The IaC is the production source of truth — manual cloud console changes are forbidden. Drift detection (Atlantis or similar) catches violations.

**Dependencies:** EPIC-21-T06.

**Complexity:** XL

---

### EPIC-21-T08 · Backup policy with tested restore

**Description:**
Configure daily Postgres snapshots (via the managed DB service) with 30-day retention. Author `infra/scripts/restore.sh` that restores from a named snapshot into a sandbox database, applies pending migrations, and runs a sanity check (row counts, schema diff vs head). Schedule a monthly restore drill (cron in `infra/scripts/`); failure pages on-call.

**Acceptance Criteria:**

- [ ] Snapshots are created daily — verified by listing snapshots in the cloud console.
- [ ] Retention policy is 30 days — verified by an old snapshot being missing.
- [ ] `restore.sh` against the most recent snapshot completes within 60 min on a real-sized dataset.
- [ ] Post-restore sanity check reports row counts within 1 % of source.
- [ ] Monthly drill runs in staging and emits a metric `backup_drill_success`; alert fires on failure.

**Technical Notes:**
Untested backups are not backups. The drill is the only way to know restore works at the moment you need it.

**Dependencies:** EPIC-21-T07.

**Complexity:** M

---

### EPIC-21-T09 · Deployment and incident runbooks

**Description:**
Author runbooks under `docs/runbooks/`. Required runbooks: `deploy.md` (release procedure including feature-flag gating and rollback), `rollback.md` (how to revert a deploy), `failed-match-run.md`, `commission-discrepancy.md`, `audit-write-failure.md`, `ingestion-backlog.md`, `auth-provider-outage.md`, `database-failover.md`, `model-incident.md` (if EPIC-20 shipped). Each runbook has: purpose, when to use, severity, step-by-step procedure with concrete commands, rollback steps, and a "tested on YYYY-MM-DD" footer.

**Acceptance Criteria:**

- [ ] Every runbook file exists with the required sections.
- [ ] Every alert from EPIC-21-T05 has a `runbook` annotation linking to one of these files.
- [ ] At least 4 runbooks have been tested in a tabletop exercise within the last 90 days — date stamps in the footer.
- [ ] The `deploy.md` runbook documents the feature-flag-then-promote pattern as the default.
- [ ] CI checks every alert rule references a file that exists.

**Technical Notes:**
Runbooks rot. The footer date forces periodic re-validation.

**Dependencies:** EPIC-21-T05.

**Complexity:** L

---

### EPIC-21-T10 · External penetration test and remediations

**Description:**
Engage an external security firm to perform a penetration test of the staging environment (production-equivalent config). Scope: API auth and authz, ingestion adapters, public form CAPTCHA bypass attempts, audit immutability, commission idempotency, sensitive-data leaks, OWASP Top 10. Receive a report; file `docs/security/pentest-<date>.md`. Every Critical/High finding either closed with a linked PR or risk-accepted with sign-off from the security owner.

**Acceptance Criteria:**

- [ ] Report PDF stored in `docs/security/` and indexed in `docs/security/README.md`.
- [ ] Every Critical and High finding has an entry in `docs/security/pentest-<date>-tracking.md` with status: `closed | risk-accepted | in-progress` and a linked issue/PR.
- [ ] Zero open Critical findings at the time of production launch.
- [ ] All Medium findings have a planned remediation date.
- [ ] The "security owner" sign-off is captured (e.g. in `docs/security/sign-off.md`) for any risk-accepted finding.

**Technical Notes:**
The pen test is the final pre-launch gate. Closing findings before launch is far cheaper than after.

**Dependencies:** EPIC-21-T01, EPIC-21-T02, EPIC-21-T03, EPIC-21-T06, EPIC-21-T07.

**Complexity:** XL

---

### EPIC-21-T11 · Production smoke test suite

**Description:**
Author `apps/api/test/smoke/` (Playwright + API tests) that hits the deployed environment via its public URL. Runs after every deploy as a gate. Tests: auth login, create loan case, list lender products, run a match against a seeded test case, view the corresponding audit event, export a small CSV of audit events. Each test uses a dedicated `smoke-test` user with isolated org so production data is not affected.

**Acceptance Criteria:**

- [ ] `pnpm smoke --url=https://api.staging.ledgerarc.com` runs all smoke tests and exits 0 on success.
- [ ] Total runtime < 5 minutes.
- [ ] Each test cleans up its created data on completion.
- [ ] A failing smoke test triggers an automatic rollback via the deploy pipeline.
- [ ] The smoke test runs in CI on every deploy to staging and production.

**Technical Notes:**
Smoke tests are not unit or integration tests — they verify the wired system end-to-end against the real environment. Keep them few, deterministic, and fast.

**Dependencies:** EPIC-21-T06, EPIC-21-T07.

**Complexity:** L
