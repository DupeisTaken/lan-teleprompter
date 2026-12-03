# Pull requests

Keep each pull request focused on a single problem or linked
[issue](issues.md). Lead the PR description with the concrete problem and
resulting behavior, complete the checklist in
[`.github/pull_request_template.md`](../../.github/pull_request_template.md),
and record exact verification commands and any unverified scope.

Close delivered issues through the PR (`Closes #<number>`) while leaving broader
tracking issues open until their full scope is complete.

## Pull request size labels

The [PR Size workflow](../../.github/workflows/pr-size.yml) maintains one
`code:` label and at most one `docs:` label whenever a PR is opened, reopened,
updated, edited (including base changes), or switched between draft and ready,
across all target branches and forks.

Size counts added plus deleted lines from the PR's merge base
(`base...head`), ignoring whitespace and blank lines. Binary files count as
zero. Tests and documentation are excluded from `code:` size, so a docs-only or
test-only PR receives `code:XS` (never falling back to the total diff).
Thresholds measure code/config churn, not review risk.

| Label      | Effective changed lines |
| ---------- | ----------------------- |
| `code:XS`  | 0–9                     |
| `code:S`   | 10–29                   |
| `code:M`   | 30–99                   |
| `code:L`   | 100–499                 |
| `code:XL`  | 500–999                 |
| `code:XXL` | 1,000+                  |

- **Test exclusions:** `test/`, `tests/`, `__tests__/`, `*.test.*`, `*.spec.*`,
  `scripts/smoke-*`.
- **Documentation exclusions:** `docs/**`, plus `README.md` and `AGENTS.md` at
  any depth.
- **Counted as code/config:** `src/**`, `.github/**`, `scripts/check-docs.mjs`,
  root config files, and lockfiles.

An independent `docs:` label counts additions plus deletions in `docs/**` and
`README.md` / `AGENTS.md` at any depth (`0` lines = no `docs:` label; there is
no `docs:XS`):

| Label      | Documentation changed lines |
| ---------- | --------------------------- |
| `docs:S`   | 1–29                        |
| `docs:M`   | 30–99                       |
| `docs:L`   | 100–499                     |
| `docs:XL`  | 500–999                     |
| `docs:XXL` | 1,000+                      |

A docs-only PR can therefore carry `code:XS` + `docs:L`, while a mixed PR
carries both sizes. The workflow creates missing label definitions, keeps colors
and descriptions synchronized, removes stale size labels, and preserves all
other labels (such as `bug`, `enhancement`, `feature`, or `documentation`).

The `pull_request_target` job uses the built-in `GITHUB_TOKEN` and inspects PR
commits strictly as Git data (never checking out PR code, installing
dependencies, or restoring caches). If fetching `refs/pull/<number>/head` fails,
it falls back once to the API-reported immutable head SHA from `origin` and
verifies exact SHA equality before writing labels.

Because GitHub blocks `pull_request_target` by default on public repositories,
`DupeisTaken/lan-teleprompter` maintains an active repository Actions policy
(`Allow pull_request_target for PR Size`) scoped exclusively to
`.github/workflows/pr-size.yml`. Keep that policy scoped to this workflow file
so fork PRs remain auto-labeled without opening `pull_request_target` for other
workflows.

[Contributor guidance](README.md) · [Documentation home](../README.md).
