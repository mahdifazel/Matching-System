# LedgerArc

The LedgerArc Hybrid Loan Matching Platform — a broker → lender matching service with a governed, versioned, rules-first scoring engine and a strict access-control and commission-ledger story. Backend is a TypeScript Fastify modular monolith on PostgreSQL + Prisma; frontend is React + Tailwind v4 across three portals (broker, lender, admin) composed from a shared design system. Everything in this repo follows the operating rules in [`CLAUDE.md`](./CLAUDE.md).

## Getting started

Prerequisites:

- Node 22 LTS (pinned in [`.nvmrc`](./.nvmrc); the easiest path is `nvm install && nvm use`)
- `corepack` enabled (ships with Node 22) — provides the pinned `pnpm@9.15.0`
- A POSIX shell (the husky hooks under [`.husky/`](./.husky) are `sh` scripts)

Bootstrap:

```sh
pnpm install
```

`pnpm install` runs the `prepare` script, which installs the git hooks (`.husky/pre-commit` runs `lint-staged`, `.husky/commit-msg` runs `commitlint`).

## Scripts

| Script               | What it does                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| `pnpm typecheck`     | `tsc --build` across all packages via project references                                              |
| `pnpm lint`          | `madge --circular` (cycle gate) + `eslint --max-warnings 0`                                           |
| `pnpm lint:fix`      | `eslint --fix`                                                                                        |
| `pnpm format`        | `prettier --write .`                                                                                  |
| `pnpm format:check`  | `prettier --check .` (used in CI)                                                                     |
| `pnpm test`          | `vitest run` (single aggregated run across the workspace via `projects`)                              |
| `pnpm test:coverage` | Per-package coverage with thresholds (85 % backend, 80 % UI); writes `coverage/lcov.info` per package |
| `pnpm test:watch`    | Vitest watch mode                                                                                     |

## Workspace layout

```
apps/
  api/        # Fastify backend (modular monolith, hexagonal layering)
  web/        # React frontend (broker / lender / admin portals)
packages/
  contracts/  # Zod schemas + inferred types — the single canonical contract
  domain/     # Pure business logic (eligibility, scoring, ranking, commission)
  ui/         # LedgerArc design system (tokens + primitive components)
```

The dependency rule: `apps/api → contracts + domain`, `apps/web → contracts + ui`, `packages/domain → contracts`, `packages/ui` is framework-pure, `packages/contracts` has no upstream dependencies. The `packages/domain` boundary is enforced by an ESLint rule that forbids importing Fastify, Prisma, or any `infra/` module from domain code.

## Where things live

- **Engineering standards** — [`CLAUDE.md`](./CLAUDE.md): skill-loading rule, mandatory `/review` `/simplify` `/security-review` cycle, TDD, commit format, universal code/architecture/API/data/accessibility rules.
- **EPIC registry** — [`EPICS.md`](./EPICS.md): the 21 EPICs ordered by dependency, with the Progress table at the top.
- **Per-EPIC task breakdowns** — [`epics/`](./epics/): one file per EPIC with full task descriptions, acceptance criteria, technical notes, and complexity ratings.
- **Domain skills** — [`.claude/skills/`](./.claude/skills/): the 73 LedgerArc skills (engine specs, design system rules, testing strategy). Read the relevant ones **before** starting a task — see CLAUDE.md §1.
- **CI workflow** — [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) and its [README](./.github/workflows/README.md).

## CI

Every PR runs `install → (lint, typecheck, test) → required-checks`. The `Required checks` job is the only status mark to require in branch protection — it transitively gates all three. Coverage `lcov.info` per package is uploaded as the `coverage` artefact, and a sticky PR comment lists per-package coverage status.

## Contributing

- Branch per task: `<type>/<short-slug>` (e.g. `feat/eligibility-engine`).
- Commit messages follow Conventional Commits restricted to nine types (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`, `security`, `ci`). The `commit-msg` hook validates this; `CLAUDE.md` §4 has the full format.
- Every task ends with a PR that passes the three review passes (`/review`, `/simplify`, `/security-review`) and the CI required-checks gate.
- Skills are the source of truth on stack and conventions; if a skill and an EPIC disagree on a technical choice, follow the skill and flag the divergence in the commit body.
