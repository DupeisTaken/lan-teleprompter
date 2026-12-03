# Contributor guidance

Use this folder for the principles and procedures that govern changes to
`DupeisTaken/lan-teleprompter`. [Technical reference](../reference/README.md)
describes implemented behavior; [user and operator guides](../guides/README.md)
explain how to run and operate the studio over LAN.

## First pass for a new contributor or agent

1. Confirm the active checkout, branch, base commit, and working-tree status.
   Preserve unrelated changes.
2. Read the [architecture and protocol reference](../reference/architecture.md)
   and inspect the live source files for the area you are changing. Earlier
   chats or summaries provide context, not proof of current behavior.
3. Keep shared protocol and playback contracts in `src/shared/` as the single
   source of truth for both `src/server/` and `src/client/`.
4. Implement focused changes, add or update Vitest coverage under `tests/`, and
   run the [required checks](verification.md#required-checks).
5. Update the owning documentation in `docs/` when behavior, scripts, routes, or
   controls change, then prepare a [pull request](pull-requests.md).

## Working principles

- **Single source of truth for schemas and math**: Validate REST and WebSocket
  inputs through `src/shared/protocol.ts`, and keep playback/pace math pure in
  `src/shared/playback.ts` and `src/shared/pace.ts` so client and server never
  drift.
- **Atomic persistence**: Route disk writes through `TeleprompterStore` so
  concurrent updates stay serialized and atomic.
- **Zero-warning baseline**: Fix ESLint and TypeScript diagnostics at the root
  cause rather than weakening rules or silencing warnings.
- **Honest verification**: Run the checks for the scope you changed and record
  exact commands, results, and any unverified areas (such as physical multi-device
  LAN testing) in the PR description.
- **No runtime data in Git**: Keep `data/*.json` and `data/*.tmp` untracked
  (gitignored); starter drafts are generated in code via
  `src/shared/defaults.ts`.

## Local development quickstart

Use Node.js 22+ (matching CI):

```bash
npm ci
npm run dev
```

Useful scripts from `package.json`:

| Script                     | Purpose                                                                     |
| -------------------------- | --------------------------------------------------------------------------- |
| `npm run dev`              | Run Express/WS server (`:3000`) and Vite client (`:5173`) together          |
| `npm run build`            | Build Vite client (`dist/client`) and TypeScript server (`dist/server`)     |
| `npm run build:standalone` | Build a single-file Node.js SEA executable for the host OS/architecture     |
| `npm start`                | Run the built production server (`dist/server/server/index.js`)             |
| `npm run preview`          | Run `npm run build` followed by `npm start`                                 |
| `npm run smoke`            | Boot the built production server on port `0` and verify key routes          |
| `npm run smoke:standalone` | Boot the standalone executable outside the repo and verify embedded serving |
| `npm run format:check`     | Verify Prettier formatting across source, scripts, JSON, and Markdown       |
| `npm run format:write`     | Auto-format repository files with Prettier                                  |
| `npm run check`            | Run `eslint . --max-warnings=0` and client + server `typecheck`             |
| `npm run docs:check`       | Check Markdown links, heading anchors, templates, and npm scripts           |
| `npm test`                 | Run all Vitest unit, store, integration, and React UI tests once            |
| `npm run test:watch`       | Run Vitest in interactive watch mode                                        |

## Find the right guidance

| Task                                                     | Guide                                  |
| -------------------------------------------------------- | -------------------------------------- |
| Run local checks, understand CI workflows & branch rules | [Verification and CI](verification.md) |
| Prepare a PR and understand `code:` / `docs:` labels     | [Pull requests](pull-requests.md)      |
| Report a bug or propose an enhancement / feature         | [Issue conventions](issues.md)         |

[Documentation home](../README.md).
