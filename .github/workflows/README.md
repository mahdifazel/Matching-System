# CI workflow

`ci.yml` runs on every PR and on pushes to `main`. Jobs:

| Job               | Depends on                  | What it runs                                                                                                       |
| ----------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `install`         | —                           | Warms the pnpm store cache for the lockfile.                                                                       |
| `lint`            | `install`                   | `pnpm lint` (madge cycle check + `eslint --max-warnings 0`) and `pnpm format:check`.                               |
| `typecheck`       | `install`                   | `pnpm typecheck` (`tsc --build`).                                                                                  |
| `test`            | `install`                   | `pnpm test:coverage` per package + uploads `lcov.info` artefacts + comments per-package coverage status on the PR. |
| `required-checks` | `lint`, `typecheck`, `test` | Fails if any of the three did not succeed.                                                                         |

## Branch protection

Mark **`Required checks`** as the only required status check in the `main` branch protection rules. It transitively gates all three parallel jobs and is the single check the merge button consults.

## Node version

Node is read from `.nvmrc` via `actions/setup-node@v4`. `engine-strict=true` in `.npmrc` plus `engines.node ^22.11.0` in `package.json` cause `pnpm install` to fail loudly if the runner ever drifts from the project's Node 22 pin.

## pnpm cache

`actions/setup-node@v4`'s `cache: pnpm` option keys the pnpm store on `pnpm-lock.yaml`. Warm runs should reuse the store and complete `pnpm install --frozen-lockfile` in a few seconds.
