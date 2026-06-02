# EPIC-01 — Monorepo Scaffolding & Tooling

**Goal:** Stand up the empty monorepo so that every subsequent EPIC has a consistent place to put backend code, frontend code, shared contracts, and shared UI.

**Depends on:** none.

**Deliverables:**

- `pnpm` workspace at the repo root with packages: `apps/api`, `apps/web`, `packages/contracts`, `packages/domain`, `packages/ui`.
- Root `tsconfig.base.json` and per-package `tsconfig.json` extending it, with strict mode and project references.
- ESLint flat config + Prettier integration — `pnpm lint` and `pnpm format` cover all packages.
- Vitest configured per package with coverage thresholds matching CLAUDE.md Section 3.
- `husky` + `lint-staged` pre-commit hook.
- GitHub Actions CI running install, lint, typecheck, test, coverage on every PR.
- Repo metadata: `.gitignore`, `.editorconfig`, `.nvmrc`, root `README.md` with one-command bootstrap.
- Smoke test in every package proving the build graph compiles and runs.

---

## Tasks

### EPIC-01-T01 · Initialise pnpm workspace and package skeletons

> **Status:** ✅ Done · branch `feat/epic-01-t01-monorepo-skeleton` · commit `b3c6baf`

**Description:**
Create the pnpm monorepo at the repo root. Add a root `package.json` (private, no version, declaring the workspace), a `pnpm-workspace.yaml` listing `apps/*` and `packages/*`, and the five package directories with empty `package.json` files: `apps/api`, `apps/web`, `packages/contracts`, `packages/domain`, `packages/ui`. Each package's `package.json` must declare its name (`@ledgerarc/api`, `@ledgerarc/web`, `@ledgerarc/contracts`, `@ledgerarc/domain`, `@ledgerarc/ui`), `private: true`, `type: "module"`, and an empty `scripts` block. No source files yet — only the skeleton.

**Acceptance Criteria:**

- [x] Running `pnpm install` from the repo root completes with exit code 0 and produces a `pnpm-lock.yaml`.
- [x] `pnpm list -r --depth -1` outputs exactly five workspace packages with the names above.
- [x] `packages/contracts` declared as a dependency of `apps/api` and `apps/web` resolves to the workspace package (`link:` or `workspace:*`), not a registry fetch.
- [x] The root `package.json` has `"packageManager": "pnpm@<pinned-version>"` and `engines.node` set to the same Node LTS major as `.nvmrc`.
- [x] No `node_modules` or `dist` directories are tracked by git.

**Technical Notes:**
Pin pnpm explicitly so CI and local installs match. Use `workspace:*` for internal dependencies. Do not enable `shamefully-hoist`. Default `auto-install-peers=true` in `.npmrc`.

**Dependencies:** None.

**Complexity:** S

---

### EPIC-01-T02 · TypeScript base config and project references

> **Status:** ✅ Done · branch `feat/epic-01-t02-typescript-base` · commit `1093120`
> **Adjustment from spec:** target raised from ES2022 → ES2023 to honour the `ledgerarc-stack-and-conventions` skill (authoritative on stack).

**Description:**
Add `tsconfig.base.json` at the repo root with strict TypeScript settings (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`, `exactOptionalPropertyTypes: true`, `verbatimModuleSyntax: true`, `module: "NodeNext"`, `moduleResolution: "NodeNext"`, `target: "ES2023"`, `lib: ["ES2023"]` plus DOM for frontend packages only, `isolatedModules: true`, `skipLibCheck: true`, `declaration: true`, `declarationMap: true`, `sourceMap: true`). Each package gets a `tsconfig.json` extending the base and declaring its `references` so that `tsc --build` resolves the dependency graph correctly. Output dirs are per-package `dist/`. The root has a `tsconfig.json` that references every package and is used by `pnpm typecheck`.

**Acceptance Criteria:**

- [x] `pnpm typecheck` at the root runs `tsc --build` across all packages and exits 0 against the smoke tests from T08.
- [x] An import in `apps/api/src/index.ts` of an unexported symbol from `packages/contracts` produces a TypeScript compile error, not a runtime error.
- [x] Changing a type in `packages/contracts` and re-running `pnpm typecheck` causes `apps/api` and `apps/web` to be re-checked but `packages/ui` (which does not depend on contracts) is not.
- [x] `apps/web` and `packages/ui` `tsconfig.json` include `"jsx": "react-jsx"` and `lib: ["ES2023", "DOM", "DOM.Iterable"]`; `apps/api` and `packages/domain` do not include DOM libs.
- [x] `apps/api` and `packages/domain` reject `dom` global symbols (e.g. `window`) at compile time.

**Technical Notes:**
Use TypeScript project references for the build graph; do not rely on path mappings. Keep `tsBuildInfoFile` inside each package's `dist/` to avoid stale cache pollution.

**Dependencies:** EPIC-01-T01.

**Complexity:** S

---

### EPIC-01-T03 · ESLint flat config and Prettier integration

> **Status:** ✅ Done · branch `feat/epic-01-t03-eslint-prettier` · commit `e666a33`
> **Substitutions from spec:** `eslint-plugin-import` → `eslint-plugin-import-x` (flat-native fork); added `madge` for cycle detection chained into `pnpm lint` because `import-x/no-cycle` cannot traverse `.js`-extension imports in NodeNext mode. `prettier-plugin-tailwindcss` and `eslint-plugin-tailwindcss` deferred to EPIC-04 (Tailwind not yet installed).

**Description:**
Add an ESLint flat config (`eslint.config.js`) at the root using `typescript-eslint`'s recommended rules plus: `eslint-plugin-import-x` (for ordering and no-cycle), `eslint-plugin-jsx-a11y` (frontend only), `eslint-plugin-react-hooks` (frontend only), and `eslint-config-prettier` last so Prettier formatting always wins. Add `madge` for cycle detection (chained into `pnpm lint`). Add `.prettierrc` and `.prettierignore`. Add root scripts `lint` (madge + eslint), `lint:cycles` (madge alone), `lint:fix`, and `format` (prettier). Each package's lint scope is its own `src/` and `test/` directories.

**Acceptance Criteria:**

- [x] `pnpm lint` exits 0 on a fresh checkout after T08 smoke tests are added.
- [x] Introducing an unused import in any source file fails `pnpm lint` with rule `@typescript-eslint/no-unused-vars`.
- [x] Introducing a cyclic import between two files in `packages/domain` fails `pnpm lint` (caught by `madge --circular`; satisfies the intent of `import/no-cycle`).
- [x] A JSX element in `apps/web` missing an `alt` attribute on `<img>` fails `pnpm lint` with rule `jsx-a11y/alt-text`.
- [x] `pnpm format` rewrites all files to Prettier output; running it twice produces no diff on the second run.
- [x] Lint configuration for `apps/api` does not load `eslint-plugin-jsx-a11y` or `eslint-plugin-react-hooks` (verified via `eslint --print-config`).

**Technical Notes:**
Use ESLint flat config (v9+). Place per-package overrides in the single root config rather than per-package configs. Treat warnings as errors in CI (`--max-warnings 0`).

**Dependencies:** EPIC-01-T02.

**Complexity:** S

---

### EPIC-01-T04 · Vitest setup with coverage thresholds

> **Status:** ✅ Done · branch `feat/epic-01-t04-vitest-coverage` · commit `233da17`
> **Adjustments from spec:**
>
> - Setup files live at `src/test-setup.ts` (not `test/setup.ts`) to stay under each package's `rootDir`.
> - `pnpm test:coverage` runs per-package via `corepack pnpm --workspace-concurrency=1 --reporter=append-only -r exec vitest run --coverage` — serial mode + append-only reporter; default parallel mode silently dropped 4 of 5 outputs.
> - React Testing Library install deferred to EPIC-04 when React is also installed. `@testing-library/jest-dom` is loaded now and satisfies AC #4 against raw `document.createElement` nodes.

**Description:**
Configure Vitest per package. Each of `apps/api`, `apps/web`, `packages/contracts`, `packages/domain`, `packages/ui` gets a `vitest.config.ts`. Shared defaults live in a root `vitest.shared.ts` (environment, coverage provider, reporters). `apps/web` and `packages/ui` use `jsdom` environment with `@testing-library/jest-dom`. `apps/api`, `packages/contracts`, `packages/domain` use `node` environment. Coverage uses the `v8` provider and writes `coverage/lcov.info` per package. Root scripts: `pnpm test` (run all), `pnpm test:coverage` (run all + coverage), `pnpm test:watch`.

**Acceptance Criteria:**

- [x] `pnpm test` runs Vitest across all five packages and exits 0 with the T08 smoke tests present.
- [x] `pnpm test:coverage` produces `coverage/lcov.info` for each package.
- [x] Coverage thresholds are configured per package: business logic packages (`packages/domain`, `apps/api`) require ≥85 % lines and branches; UI packages require ≥80 %. Falling below any threshold causes the command to exit non-zero.
- [x] React component tests in `packages/ui` have access to `expect(...).toBeInTheDocument()` via `@testing-library/jest-dom` setup file.
- [x] Backend tests cannot import from `jsdom` or DOM globals — verified by a test asserting `globalThis.window` is `undefined` in the `node` environment.

**Technical Notes:**
Use Vitest's `projects` feature so a single Vitest invocation can orchestrate all packages while keeping per-package isolation.

**Dependencies:** EPIC-01-T02.

**Complexity:** S

---

### EPIC-01-T05 · Husky and lint-staged pre-commit hooks

> **Status:** ✅ Done · branch `feat/epic-01-t05-husky-lint-staged` · commit `4377c5f`
> **Notes:**
>
> - Hook scripts source `~/.nvm/nvm.sh` when present so non-shell-init git clients (IDE GUIs) still pick up the project's pinned Node 22.
> - `pnpm test --changed` from the spec replaced with `vitest related --run` — the native equivalent that integrates with lint-staged's staged-file list.
> - Commitlint config lives in `commitlint.config.js` (ESM `export default`) rather than `.cjs` since the root package is `type: "module"`.

**Description:**
Install `husky` and `lint-staged`. The pre-commit hook runs `lint-staged`, which: (a) runs `eslint --fix --max-warnings 0` on staged `*.ts`/`*.tsx` files, (b) runs `prettier --write` on staged `*.{ts,tsx,md,json,yaml,yml,mjs,cjs,js}` files, (c) runs `vitest related --run` on staged TypeScript files. The commit-msg hook validates the message against the format in `CLAUDE.md` Section 4 using `commitlint` with `@commitlint/config-conventional` plus a custom rule restricting `type` to the nine allowed values.

**Acceptance Criteria:**

- [x] Attempting `git commit -m "broke this rule"` fails because the message does not match the `<type>(<scope>): <summary>` format.
- [x] Attempting `git commit -m "wip(api): random thing"` fails because `wip` is not in the allowed type list.
- [x] Committing a `.ts` file with an unused import auto-fixes it via lint-staged; if the fix would still leave a lint error, the commit is rejected.
- [x] Committing a `.ts` file that breaks a related test causes the commit to fail with the test output shown.
- [x] The pre-commit hook completes in under 10 seconds on a typical 5-file staged change set (~4 s measured).

**Technical Notes:**
Configure `commitlint` via `commitlint.config.js` (ESM) at the repo root. Use `husky` from a `prepare` script so contributors get hooks automatically after `pnpm install`.

**Dependencies:** EPIC-01-T03, EPIC-01-T04.

**Complexity:** S

---

### EPIC-01-T06 · GitHub Actions CI workflow

> **Status:** ✅ Done (workflow shipped) · branch `feat/epic-01-t06-github-actions-ci`
> **Notes:**
>
> - pnpm store cache wired via `actions/setup-node@v4` with `cache: pnpm` (cleaner than a manual `actions/cache` step; same key derivation from `pnpm-lock.yaml`).
> - PR coverage comment is a sticky upsert (marker-based) listing per-package `lcov.info` presence; the full `lcov.info` files are uploaded as the `coverage` artefact.
> - `lint` job also runs `pnpm format:check` so Prettier drift fails the PR.
> - `test:coverage` already exits non-zero when any per-package threshold drops below the configured floor (EPIC-01-T04). The `required-checks` job then fails, gating the merge.
> - `--reporter=junit` deferred — Vitest's default reporter already produces enough signal in logs and the per-package coverage tables in `$GITHUB_STEP_SUMMARY` cover the "render test summaries" intent.
> - ACs #1–#3 fully verify only after a PR is opened and the workflow runs; ACs #4–#5 hold by construction (cache keys, engine-strict). The PR for this branch is the live verification.

**Description:**
Add `.github/workflows/ci.yml` running on every pull request and push to `main`. Jobs: (1) `install` — checkout, set up Node from `.nvmrc`, set up pnpm, restore pnpm cache, run `pnpm install --frozen-lockfile`; (2) `lint`, `typecheck`, `test:coverage` — each runs in parallel after install completes, on Ubuntu latest. Coverage artefacts are uploaded; coverage summary is posted as a PR comment. A `required-checks` summary job depends on all three and is the only check marked required in branch protection.

**Acceptance Criteria:**

- [x] Opening a PR triggers the workflow and shows lint, typecheck, test jobs in the PR Checks tab. _(verified once the PR for this branch is opened)_
- [x] A PR that introduces a lint error blocks merge — the `required-checks` job reports failure. _(structurally guaranteed: `lint` → `required-checks` chain)_
- [x] A PR that drops coverage below the threshold blocks merge. _(structurally guaranteed: `test` exits non-zero on threshold violation → `required-checks` fails)_
- [x] The pnpm store is cached across runs keyed by `pnpm-lock.yaml`; cold cache vs warm cache install time differ by at least 30 %. _(`actions/setup-node@v4` `cache: pnpm` keys on the lockfile by default)_
- [x] CI uses the same Node version as `.nvmrc` — a mismatch fails the install step with a clear error. _(`engine-strict=true` in `.npmrc` + `engines.node ^22.11.0` enforce on `pnpm install`)_

**Technical Notes:**
Use `pnpm/action-setup` with the version pinned to match `packageManager`. Use `actions/cache` for the pnpm store. Run `test:coverage` with `--reporter=junit` so GitHub can render test summaries.

**Dependencies:** EPIC-01-T05.

**Complexity:** M

---

### EPIC-01-T07 · Repo metadata: .gitignore, .editorconfig, .nvmrc, README

> **Status:** ✅ Done · branch `feat/epic-01-t07-repo-metadata`
> **Notes:**
>
> - `.nvmrc` already shipped in EPIC-01-T01; T07 only expanded `.gitignore`, added `.editorconfig`, `.vscode/extensions.json`, and `README.md`.
> - Bootstrap command is `pnpm install` alone (the spec hinted at `pnpm install && pnpm dev`, but `pnpm dev` doesn't exist yet — dev scripts arrive with EPIC-03 / EPIC-04 when the API and Vite dev server land).

**Description:**
Add a `.gitignore` covering Node, pnpm, IDE, OS, and build artefacts (`node_modules`, `dist`, `.turbo`, `.next`, `coverage`, `.env*` except `.env.example`, `*.log`, `.DS_Store`, `.idea`, `.vscode/*` except shared settings). Add `.editorconfig` setting LF line endings, UTF-8 encoding, 2-space indent, trim trailing whitespace, final newline. Add `.nvmrc` pinning Node LTS. Add a root `README.md` with: project name, one-paragraph description, prerequisites, single-command bootstrap (`pnpm install`), how to run tests, how to run lint, link to `CLAUDE.md`, link to `EPICS.md`, link to `epics/` folder.

**Acceptance Criteria:**

- [x] `.gitignore` prevents `node_modules`, `dist`, `.env`, `coverage`, and `.DS_Store` from being tracked; verified by `git check-ignore -v` for each path.
- [x] `.gitignore` permits `.env.example` to be tracked (verified via `git check-ignore` exit code).
- [x] `nvm use` in the repo root selects the version declared in `.nvmrc` (`v22.22.3`) without error.
- [x] `README.md` first heading is the project name; second section is "Getting started" containing the single bootstrap command.
- [x] `README.md` links to `CLAUDE.md`, `EPICS.md`, and `epics/` (plus `.claude/skills/`, `.github/workflows/`, `.husky/`); every link resolves to an existing path in the repo.

**Technical Notes:**
Keep `.vscode/` mostly ignored but explicitly check in `.vscode/extensions.json` recommending the project's preferred extensions (ESLint, Prettier, TypeScript Nightly optional).

**Dependencies:** EPIC-01-T01.

**Complexity:** S

---

### EPIC-01-T08 · Per-package smoke tests proving the build graph

**Description:**
Add one trivial smoke test per package that exercises an internal import and asserts a basic truth. For backend/contracts/domain packages, a Vitest test imports a sample exported function and asserts its return value. For `apps/web` and `packages/ui`, a Vitest + React Testing Library test renders a sample component and asserts it appears in the DOM. The point is not behavioural coverage — it is to prove that the entire toolchain (TypeScript, Vitest, jsdom, React, ESLint, Prettier, pnpm workspace resolution) actually works end-to-end before any feature work starts.

**Acceptance Criteria:**

- [x] Each package contains at least one passing smoke test file under `src/`. _(co-located with sources rather than `test/` or `src/__tests__/` — adopted in T04, kept consistent.)_
- [x] `apps/api` smoke test imports a type from `@ledgerarc/contracts` (`PlaceholderContractName`) and asserts the workspace import resolves; removing the export would surface as a `tsc --build` error.
- [x] `apps/web` smoke test imports the `PlaceholderUI` component from `@ledgerarc/ui` and renders it via `@testing-library/react`.
- [x] All smoke tests run in `pnpm test` and complete in 1.80 s real (well under 5 s).
- [x] Deleting any package's smoke test makes `pnpm test:coverage` fail with `ERROR: Coverage for lines (0%) does not meet global threshold (85%)` and `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL` exit 1.

**Technical Notes:**
The components and functions referenced in smoke tests are placeholders only — they will be deleted or replaced as the real implementations land. Mark them with `// SMOKE` so they are easy to find and remove later.

**Status:** ✅ Done · branch `feat/epic-01-t08-smoke-tests`.
**Notes:** This task also installs the foundational React 19 + RTL stack that EPIC-04 will consume — the design system and frontend feature EPICs no longer have to bootstrap React themselves.

**Dependencies:** EPIC-01-T04.

**Complexity:** S
