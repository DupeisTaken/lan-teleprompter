# Verification and CI

Run local checks serially from the repository root before opening or updating a
pull request.

## Required checks

Every pull request targeting `main` must pass the required `verify` status check
from [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml). Run the same
commands locally before pushing:

```bash
npm run format:check
npm run check
npm run docs:check
npm test
npm run build
npm run smoke
```

| Change scope                            | Minimum local verification                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------- |
| Documentation or `.github/` templates   | `npm run format:check`, `npm run docs:check`                                           |
| Shared math or protocol (`src/shared/`) | `npm run format:check`, `npm run check`, `npm test`                                    |
| Server or store (`src/server/`)         | `npm run format:check`, `npm run check`, `npm test`, `npm run build`, `npm run smoke`  |
| Client UI (`src/client/`)               | `npm run format:check`, `npm run check`, `npm test`, `npm run build` (+ browser check) |
| CI workflows or scripts (`scripts/`)    | Full suite above                                                                       |

## CI workflows

### Core CI ([`.github/workflows/ci.yml`](../../.github/workflows/ci.yml))

Triggers on pushes to `main`, on all pull requests (including stacked PRs), and
via `workflow_dispatch`. Concurrency cancels superseded runs for the same PR or
branch ref.

| Job      | Node | What it verifies                                                                                         |
| -------- | ---- | -------------------------------------------------------------------------------------------------------- |
| `checks` | 22   | `npm run format:check`, `npm run check` (ESLint `--max-warnings=0` + `tsc`), `npm run docs:check`        |
| `tests`  | 22   | `npm test` (Vitest unit, store, HTTP+WS integration, and React Testing Library UI suites)                |
| `build`  | 22   | `npm run build` (Vite client + `tsc -p tsconfig.server.json`) and `node scripts/smoke-server.mjs`        |
| `verify` | —    | Fail-closed aggregator (`if: always()`) requiring `checks`, `tests`, and `build` to all report `success` |

### PR Size ([`.github/workflows/pr-size.yml`](../../.github/workflows/pr-size.yml))

Automatically applies one `code:` label (`code:XS`–`code:XXL`) and, when
documentation files change, one `docs:` label (`docs:S`–`docs:XXL`). Because
GitHub blocks `pull_request_target` by default on public repositories, this
workflow relies on the repository's active Actions policy
(`Allow pull_request_target for PR Size`, scoped only to
`.github/workflows/pr-size.yml`). See
[pull request size labels](pull-requests.md#pull-request-size-labels).

### Release ([`.github/workflows/release.yml`](../../.github/workflows/release.yml))

Triggers on version tag pushes (`v*`) or manually via `workflow_dispatch`.
Re-runs `checks` and `tests`, builds and smoke-tests single-file Node.js SEA
standalone executables across Windows (`x64`), macOS (`arm64` and `x64`), and
Linux (`x64` and `arm64`), packs and smoke-tests the npm CLI tarball, publishes
all archives plus `SHA256SUMS.txt` to GitHub Releases on `v*` tags, and
optionally publishes to npm when `NPM_TOKEN` is configured.

## Branch protection (`Protect main`)

The `main` branch of `DupeisTaken/lan-teleprompter` is protected by an active
GitHub repository ruleset (`Protect main`) matching the following policy:

- **No branch deletion** and **no force-pushes** (`non_fast_forward`).
- **Pull requests required** before merging into `main`:
  - Stale approving reviews dismissed on new pushes.
  - All review conversation threads must be resolved before merge.
  - Merge commits, squash merges, and rebase merges are allowed.
- **Required status checks**:
  - `verify` (from GitHub Actions) must succeed.
  - Strict up-to-date policy (`strict_required_status_checks_policy: true`):
    branches must be up to date with `main` before merging.

## Dependency security checks

Run `npm audit` periodically when updating `package.json` or
`package-lock.json`. Resolve actionable advisories within supported dependency
ranges without weakening lint rules or test coverage.

## Handoff record

In the pull request description, record:

- The problem solved and resulting behavior.
- Linked issue(s) (`Closes #<n>` or `Related to #<n>`).
- Exact local verification commands run and their results.
- Any unverified scope (for example, live multi-device iOS/Android LAN testing).

[Contributor guidance](README.md) · [Documentation home](../README.md).
