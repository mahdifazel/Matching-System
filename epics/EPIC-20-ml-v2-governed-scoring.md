# EPIC-20 — ML V2 Governed Scoring

**Goal:** Augment the V1 rules-based scoring with ML predictions (response, terms, completion, price, decline, broker-quality) behind a governance gate that logs feature inputs, model version, and explanation for every prediction.

**Depends on:** EPIC-11, EPIC-15.

**Deliverables:**

- Feature store schema and ingestion job.
- Model registry table.
- `MLInferenceService` with shadow/active modes.
- ML-augmented ranking path behind a flag.
- Inference logging with SHAP-style top-3 contributors.
- ML vs rules comparison screen.
- 100 % branch coverage on adapter and feature builder.

---

## Tasks

### EPIC-20-T01 · Feature store schema and ingestion job

**Description:**
Define `feature_vectors` table: `id`, `entityType` (`loan_case`|`lender`|`broker`), `entityId`, `featureSetVersion`, `features: jsonb`, `computedAt`. Implement `BuildFeatureVectorsJob` that scans `analytics_events`, computes per-entity feature vectors (response rate over 30/90d, terms-issued rate, completion rate, dispute rate, avg loan-size, sector concentration, etc.), and writes a row per entity per day. Features are deterministic given the same input window.

**Acceptance Criteria:**

- [ ] Running the job twice on the same window produces identical feature vectors — verified.
- [ ] The feature set is versioned; changing the set bumps `featureSetVersion` and a new row per entity is produced (prior rows preserved).
- [ ] The job processes 10 k entities in < 5 min on the CI runner.
- [ ] Feature schema is validated by Zod (`FeatureVectorSchema` in contracts); malformed vectors are rejected.
- [ ] 100 % branch coverage on the feature builder.

**Technical Notes:**
Daily rows let models train on any historical window. Storage grows linearly with entities × days; partitioned by month for query performance.

**Dependencies:** EPIC-15-T02.

**Complexity:** L

---

### EPIC-20-T02 · Model registry

**Description:**
Define `model_versions` table: `id`, `name`, `version`, `featureSetVersion`, `trainedAt`, `metrics: jsonb` (precision, recall, calibration), `status: 'shadow'|'active'|'retired'`, `artifactUri` (pointer to serialised model in object storage), `createdBy`. Admin endpoints to register a model, promote to active, retire. One `active` model per `name` at a time via partial unique index.

**Acceptance Criteria:**

- [ ] `POST /v1/admin/models` registers a new model in `shadow` status; only `platform_admin` can call.
- [ ] Promoting a model to `active` retires the prior active model of the same name atomically.
- [ ] Two `active` rows for the same `name` are forbidden by the partial unique index.
- [ ] `artifactUri` is validated to point to the configured object storage bucket; arbitrary URIs are rejected.
- [ ] Model metrics conform to a Zod schema requiring at least `precision`, `recall`, `calibrationBrierScore`.

**Technical Notes:**
Artefacts live in object storage (S3-compatible); the DB stores only metadata. Loading the artefact is the inference service's job (T03).

**Dependencies:** EPIC-15-T01.

**Complexity:** M

---

### EPIC-20-T03 · `MLInferenceService` with shadow/active modes

**Description:**
Implement `apps/api/src/modules/ml/application/inference-service.ts` exposing `predict(modelName, features): Promise<{ value: number, explanation: SHAPContributor[], modelVersion: string }>`. Loads the active or shadow model by name from object storage (cached in memory with LRU eviction). Inference runs in-process for small models; large models route to a separate service via HTTP. The service returns predictions for both shadow and active models when both are present — the caller decides which to use.

**Acceptance Criteria:**

- [ ] `predict("response_likelihood", features)` returns a value in [0, 1] when the active model exists.
- [ ] If no active model exists, `predict` throws `ModelNotAvailableError`.
- [ ] Shadow predictions are computed and returned alongside active predictions when both are registered.
- [ ] Model loading is cached; a second call to the same model does not reload from object storage (verified by mocking the storage client).
- [ ] Coverage on the service ≥ 95 %; the loading and caching paths are exercised.

**Technical Notes:**
Use ONNX Runtime for in-process inference for portability. Large models (> 100 MB) go to a dedicated inference service; document the cutover threshold.

**Dependencies:** EPIC-20-T01, EPIC-20-T02.

**Complexity:** L

---

### EPIC-20-T04 · ML-augmented ranking path

**Description:**
Extend `RankingService` (EPIC-12) to optionally include ML predictions as additional score components when the active scoring weight version's `mlEnabled: true` flag is set. ML components are: `response_likelihood`, `terms_likelihood`, `completion_likelihood`, `price_band_prediction`, `decline_likelihood`, `broker_quality_ml`. Each becomes a score component in the final breakdown with `layer: 'ml'`. Final score weight per ML component is in the weight set. Shadow mode logs predictions but does not contribute to the rank.

**Acceptance Criteria:**

- [ ] Weight version with `mlEnabled: false` produces identical results to EPIC-12 — verified by snapshot test.
- [ ] Weight version with `mlEnabled: true` and weights for ML components produces different final scores; ranks may differ.
- [ ] Each ML component appears in `scoreBreakdown` with its own `weight` and `weighted` value.
- [ ] Shadow mode: predictions are logged but `mlComponents.weight === 0` so they do not contribute — verified by inspecting `final_score` math.
- [ ] 100 % branch coverage on the new conditional code paths.

**Technical Notes:**
The flag is per weight version, not global. This lets you A/B test ML-on vs ML-off by switching weight versions.

**Dependencies:** EPIC-20-T03, EPIC-12-T02.

**Complexity:** L

---

### EPIC-20-T05 · Inference logging and SHAP-style explanations

**Description:**
Every prediction is logged to `ml_inference_events` (append-only) with `id`, `modelName`, `modelVersion`, `featureSetVersion`, `inputs: jsonb` (feature vector snapshot), `output: jsonb` (prediction value + SHAP top-3 contributors), `mode: 'shadow'|'active'`, `correlationId`, `createdAt`. SHAP contributors are derived from a model-specific explainer (per-model implementation; the `IExplainer` interface is the contract).

**Acceptance Criteria:**

- [ ] Every `predict` call writes exactly one row to `ml_inference_events`.
- [ ] The row's `inputs` contain the exact feature vector used; the `output` includes the prediction and the top-3 contributors by absolute SHAP value.
- [ ] Rows are append-only — verified by DB trigger.
- [ ] Log volume budget: 10 M rows / month max — verified by a partition strategy that drops partitions older than 18 months.
- [ ] Coverage on the logging path ≥ 95 %.

**Technical Notes:**
SHAP-style explanations enable governance review: every prediction can be inspected for which features mattered. Mandatory for regulated decisioning.

**Dependencies:** EPIC-20-T03.

**Complexity:** M

---

### EPIC-20-T06 · ML vs rules comparison screen

**Description:**
Extend the Analytics Dashboard (EPIC-15-T04) with an "ML governance" section showing: per-model precision, recall, calibration over a selectable time window; rank-change distribution (how often ML moved a product up/down compared to rules-only); top-feature importance heatmap; shadow vs active comparison if both registered.

**Acceptance Criteria:**

- [ ] Section renders only if at least one ML model is registered.
- [ ] Time range filter (30d / 90d / custom) updates all charts.
- [ ] Rank-change distribution chart shows histogram of rank deltas — verified against a seeded fixture.
- [ ] Per-model precision/recall/calibration values match the metrics in `model_versions` row.
- [ ] axe-core test passes; chart alternative-content is provided.

**Technical Notes:**
This screen is the governance review surface. Adding a model without enabling this view is forbidden — the activation endpoint refuses if the dashboard config does not list the model.

**Dependencies:** EPIC-15-T04, EPIC-20-T05.

**Complexity:** L

---

### EPIC-20-T07 · Shadow-toggle integration test

**Description:**
Integration test asserting that toggling a model from shadow to active changes ranking outcomes; toggling back restores prior outcomes; and that shadow predictions are logged but not used. Run against Testcontainers with a deterministic mock model.

**Acceptance Criteria:**

- [ ] With model in shadow: match results are identical to rules-only — verified by comparing `final_score` against a snapshot.
- [ ] With model active: match results may differ; predictions appear in `match_results.scoreBreakdown`.
- [ ] Toggling back to shadow restores rules-only results.
- [ ] Logging happens in both modes; row count grows by one per prediction either way.
- [ ] Test passes in CI in under 60 s.

**Technical Notes:**
Use a deterministic mock model (always returns 0.5) so the test is reproducible without a real artefact.

**Dependencies:** EPIC-20-T04, EPIC-20-T05.

**Complexity:** M
