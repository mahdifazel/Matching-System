# EPIC-19 — Admin Portal Feature Set

**Goal:** Platform staff can manage sources, scoring rules, commission, audit, and analytics.

**Depends on:** EPIC-06, EPIC-11, EPIC-14, EPIC-15, EPIC-16.

**Deliverables:**

- Source Management (already in EPIC-06) wired into admin AppShell.
- Rule & Score Management screen with weights/rules editor, test mode, publish, rollback.
- Commission Management (already in EPIC-14) wired into admin AppShell.
- Audit Viewer (already in EPIC-15) wired into admin AppShell.
- Analytics Dashboard (already in EPIC-15) wired into admin AppShell with dark mode.
- E2E covering weight publish + match using new version.

---

## Tasks

### EPIC-19-T01 · Wire Source Management into admin AppShell

**Description:**
Take the Source Management screen from EPIC-06-T06 and embed it in `<AppShell variant="admin">` with `<ListScreen>` layout, breadcrumb `Admin / Sources`, and the admin nav highlighting "Sources". Replace placeholder fetch wrappers with the typed API client.

**Acceptance Criteria:**

- [ ] `/admin/sources` renders the screen inside the admin shell.
- [ ] All EPIC-06-T06 ACs continue to hold.
- [ ] No remaining placeholder fetch wrappers.
- [ ] axe-core test passes.

**Technical Notes:**
Wiring task. No new behaviour.

**Dependencies:** EPIC-06-T06, EPIC-16-T02, EPIC-16-T03, EPIC-16-T05.

**Complexity:** S

---

### EPIC-19-T02 · Rule & Score Management screen

**Description:**
Implement `apps/web/src/portals/admin/scoring/` for managing scoring weights and eligibility rules. Two sub-screens. **Weights**: list of weight versions; editor for a draft version showing per-layer weights with sliders/inputs, live-validating that each layer sums to 1.0 within 1e-6; "Test mode" runs the draft against a stored fixture of historical match runs and shows a comparison table (current vs draft). Publish promotes the draft via admin endpoints (EPIC-11-T01); rollback re-activates a prior version. **Eligibility rules**: similar list + editor for `eligibility_rule_versions` (EPIC-10-T03), with a predicate enable/disable matrix and "test against fixture" mode.

**Acceptance Criteria:**

- [ ] Weight editor disables Publish while layer sums differ from 1.0; inline error shows the offending layer name and current sum.
- [ ] Test mode produces a side-by-side comparison of 100 historical match runs scored with the current vs draft weights, highlighting rank changes.
- [ ] Publish confirms via AlertDialog showing the active version's id and the version being promoted; on confirm calls the admin endpoint.
- [ ] Rollback to a prior active version is allowed for the most recent 5 versions; older versions require typed confirmation of the version id.
- [ ] Eligibility rules editor renders the predicate matrix from EPIC-10-T01; enabling/disabling a predicate generates a new rule version on save.
- [ ] axe-core test passes.

**Technical Notes:**
Test mode is read-only — it does not persist results. The historical fixture is a curated set of match runs stored in `scoring_test_fixtures`.

**Dependencies:** EPIC-11-T01, EPIC-10-T03, EPIC-16-T02, EPIC-16-T03.

**Complexity:** XL

---

### EPIC-19-T03 · Wire Commission Management into admin AppShell

**Description:**
Take the Commission Management screen from EPIC-14-T06 and embed it in the admin shell. Breadcrumb `Admin / Commission`; nav highlights "Commission". Replace placeholder fetch wrappers.

**Acceptance Criteria:**

- [ ] `/admin/commission` renders the screen inside the admin shell.
- [ ] All EPIC-14-T06 ACs hold.
- [ ] axe-core test passes.

**Technical Notes:**
Wiring task only.

**Dependencies:** EPIC-14-T06, EPIC-16-T02, EPIC-16-T03, EPIC-16-T05.

**Complexity:** S

---

### EPIC-19-T04 · Wire Audit Viewer into admin AppShell

**Description:**
Take the Audit Viewer screen from EPIC-15-T03 and embed it in the admin shell. Breadcrumb `Admin / Audit`; nav highlights "Audit". Match replay button continues to function (it does not write to DB).

**Acceptance Criteria:**

- [ ] `/admin/audit` renders the screen inside the admin shell.
- [ ] All EPIC-15-T03 ACs hold.
- [ ] axe-core test passes.

**Technical Notes:**
Wiring task only.

**Dependencies:** EPIC-15-T03, EPIC-16-T02, EPIC-16-T03.

**Complexity:** S

---

### EPIC-19-T05 · Wire Analytics Dashboard with dark-mode toggle

**Description:**
Take the Analytics Dashboard from EPIC-15-T04 and embed it in the admin shell. Breadcrumb `Admin / Analytics`; nav highlights "Analytics". A dark-mode toggle appears in the screen header and wraps the dashboard body in `<ThemeProvider theme="dark">` (or `light` if disabled). Toggle state persists per user via local storage.

**Acceptance Criteria:**

- [ ] `/admin/analytics` renders the screen inside the admin shell.
- [ ] Dark-mode toggle present in header; toggling changes the theme of the dashboard body only (the AppShell stays light per EPIC-04-T02).
- [ ] Toggle state persists across reloads via `localStorage["admin.analytics.theme"]`.
- [ ] All EPIC-15-T04 ACs hold.
- [ ] axe-core test passes in both themes.

**Technical Notes:**
The AppShell itself never adopts dark mode — only the dashboard body. This is the design system's rule and a hard constraint.

**Dependencies:** EPIC-15-T04, EPIC-16-T02, EPIC-16-T03.

**Complexity:** S

---

### EPIC-19-T06 · E2E: publish weight version, next match uses it

**Description:**
Playwright E2E: sign in as `platform_admin`, navigate to `/admin/scoring`, edit weight version draft, test against historical fixture (assert comparison renders), publish the draft, sign out, sign in as `broker`, run a match on a seeded case, assert the resulting `match_results` row references the new `scoringWeightVersionId` (via API), and the final scores differ from a reference snapshot taken with the prior version.

**Acceptance Criteria:**

- [ ] Test completes in under 3 minutes on CI.
- [ ] Passes 10 consecutive runs locally.
- [ ] Asserts the published `scoring_weight_versions` row has `status: 'active'` and the previously active row has `status: 'retired'`.
- [ ] Asserts an audit event `weights.activated` exists.
- [ ] HAR captured on failure.

**Technical Notes:**
Cross-portal test. Uses an admin user and a broker user with separate sessions in the same Playwright run.

**Dependencies:** EPIC-19-T02, EPIC-17-T01.

**Complexity:** L
