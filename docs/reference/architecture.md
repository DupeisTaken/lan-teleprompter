# Architecture and protocol reference

This document describes the implemented architecture of LAN Teleprompter Studio:
how shared deterministic math, the Express + WebSocket server, atomic JSON
storage, and the React client keep controllers and displays synchronized over a
local network.

## Repository map

| Path                     | Responsibility                                                                                 |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| `src/shared/protocol.ts` | Zod schemas and TypeScript types for drafts, display settings, playback state, WS/REST I/O     |
| `src/shared/playback.ts` | Deterministic progress interpolation, anchor rebasing, play/pause/manual/seek transitions      |
| `src/shared/pace.ts`     | Latin + CJK tokenization (`countWords`), duration estimation, Read Testing WPM & excerpts      |
| `src/shared/defaults.ts` | Default display settings, default playback state, calibration passages, starter drafts         |
| `src/server/index.ts`    | Process entrypoint (`PORT`, `HOST`, `DATA_FILE`), startup banner, `SIGINT`/`SIGTERM` cleanup   |
| `src/server/app.ts`      | Express app, REST endpoints (`/api/*`), static SPA serving (`dist/client`), WS upgrade hook    |
| `src/server/ws.ts`       | `TeleprompterHub`: client registry, validated message dispatch, snapshot broadcasting          |
| `src/server/store.ts`    | `TeleprompterStore`: serialized atomic JSON persistence (`studio-state.json`)                  |
| `src/server/network.ts`  | Non-internal IPv4 LAN interface discovery (private RFC 1918 ranges sorted first)               |
| `src/client/`            | React 19 + Tailwind CSS v4 Studio (`/`) and Fullscreen Display (`/display`) UI and hooks       |
| `tests/`                 | Vitest unit (`shared/`), store & HTTP+WS integration (`server/`), and RTL UI (`client/`) tests |
| `scripts/`               | Zero-dependency CI helpers (`check-docs.mjs`, `smoke-server.mjs`)                              |

## Deterministic playback and LAN sync

Instead of streaming 60 Hz scroll coordinates across the network, the server
maintains a single authoritative `PlaybackState` anchor and broadcasts a full
`TeleprompterSnapshot` only on state transitions (play/pause, speed change,
seek, nudge, draft change, display change, or client connect/disconnect):

```text
progress(t) = clamp(anchorProgress + max(0, (t - anchorServerTimeMs) / 1000) * rate, 0, 1)
where rate  = clampWpm(wordsPerMinute) / 60 / max(20, wordCount)
```

Key invariants implemented in `src/shared/playback.ts` and `src/server/ws.ts`:

- **Anchor rebasing**: Whenever speed (`wordsPerMinute`), play/pause/manual
  state, nudge, or live script content (`script:live-update`) changes, the
  server commits the interpolated `currentProgress` into `anchorProgress` at
  `nowMs` before mutating state. That prevents visual jumps when changing WPM or
  editing live text mid-speech.
- **Manual vs. Auto-Scroll exclusivity**: Setting `manualMode: true` forces
  `isPlaying: false`; setting `isPlaying: true` clears `manualMode: false`.
- **End-of-script auto-stop and restart**: `TeleprompterHub.getSnapshot()`
  automatically pauses playback once `currentProgress >= 1`. Starting playback
  when `anchorProgress >= 0.999` resets `anchorProgress` to `0` so the speaker
  restarts cleanly from the top.
- **Clock-offset estimation (`useTeleprompterClient`)**: On connect, each client
  sends `ping` immediately and every `5000 ms`. On `pong`, it computes round-trip
  time `rtt = now - clientSentAtMs` and estimates
  `serverOffset = serverTimeMs + rtt / 2 - now`, smoothed with an exponential
  moving average (`prev * 0.7 + estimatedOffset * 0.3`).
- **Local interpolation (`useRafProgress`)**: While `playback.isPlaying` is
  `true`, each client advances progress locally inside `requestAnimationFrame`
  using `Date.now() + clockOffsetMs`, producing 60–120 fps scrolling without
  network jitter.
- **Throttled manual scrubbing (`TeleprompterCanvas`)**: Pointer drags and wheel
  gestures update local preview position immediately and throttle outbound
  `playback:seek` frames to one message every `28 ms`, flushing the final value
  on pointer release or after a `140 ms` wheel idle timeout.
- **Auto-reconnect**: If the WebSocket closes, the client marks status as
  `reconnecting` and retries every `1200 ms`; initial hydration also fetches
  `GET /api/state` in parallel.

## WebSocket protocol (`/ws`)

All WebSocket payloads are JSON validated with Zod in `src/shared/protocol.ts`.
Invalid JSON or schema-invalid payloads return `{ type: "error", message }`.

### Client-to-server messages (`ClientMessageSchema`)

| `type`               | Payload fields                                                            | Server effect                                                             |
| -------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `hello`              | `role: "controller" \| "display"`, `name?: string` (1–60)                 | Updates connected client metadata and broadcasts snapshot                 |
| `ping`               | `clientSentAtMs: number`                                                  | Replies directly to sender with `pong` containing `serverTimeMs`          |
| `playback:set`       | `isPlaying?: boolean`, `manualMode?: boolean`, `wordsPerMinute?: 40..320` | Rebases anchor, updates playback, persists WPM if provided, broadcasts    |
| `playback:seek`      | `progress: 0..1`, `pauseIfPlaying?: boolean`                              | Jumps anchor to `progress` (optionally pausing) and broadcasts            |
| `playback:nudge`     | `deltaProgress: -1..1`                                                    | Rebases anchor, shifts by `deltaProgress`, clamps `[0, 1]`, broadcasts    |
| `playback:reset`     | _(none)_                                                                  | Resets progress to `0`, pauses playback, and broadcasts                   |
| `display:update`     | `patch: Partial<DisplaySettings>`                                         | Validates & persists display settings patch, broadcasts snapshot          |
| `script:live-update` | `draftId: string`, `title: string` (≤160), `content: string`              | If `draftId` matches active draft, rebases anchor and updates live buffer |
| `draft:select`       | `draftId: string`, `resetScroll?: boolean` (default `true`)               | Selects persisted draft, loads live buffer, optionally resets scroll      |

### Server-to-client messages (`ServerMessageSchema`)

| `type`           | Payload fields                                   | Meaning                                                     |
| ---------------- | ------------------------------------------------ | ----------------------------------------------------------- |
| `state:snapshot` | `snapshot: TeleprompterSnapshot`                 | Authoritative drafts, live buffer, playback, display, peers |
| `pong`           | `clientSentAtMs: number`, `serverTimeMs: number` | Clock-offset and RTT reply to `ping`                        |
| `error`          | `message: string`                                | Validation or lookup error returned to the requesting peer  |

## REST API (`/api/*`)

Express JSON body limit is `2mb`. Every mutating draft endpoint updates
`TeleprompterStore`, broadcasts the new snapshot to all connected WebSocket
clients, and returns `{ draft, snapshot }` (or `{ ok: true, snapshot }` for
delete).

| Method   | Path                     | Description                                                                                                     |
| -------- | ------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/health`            | Returns `{ ok: true, serverTimeMs, clientsCount }`                                                              |
| `GET`    | `/api/network`           | Returns `{ port, hostname, addresses[] }` with Studio and Display LAN URLs                                      |
| `GET`    | `/api/state`             | Returns the current `TeleprompterSnapshot`                                                                      |
| `GET`    | `/api/drafts`            | Returns `{ activeDraftId, drafts }`                                                                             |
| `POST`   | `/api/drafts`            | Creates a draft (`title`, `content`, optional `selectImmediately`, default `true`; resets scroll when selected) |
| `PATCH`  | `/api/drafts/:id`        | Updates `title` and/or `content`; syncs active live buffer without resetting scroll                             |
| `POST`   | `/api/drafts/:id/copy`   | Clones a draft with optional `title`, `content`, `selectImmediately` (auto-names `(Copy)`, `(Copy 2)`, ...)     |
| `DELETE` | `/api/drafts/:id`        | Deletes a draft; creates `Untitled Speech` if removing the final draft                                          |
| `POST`   | `/api/drafts/:id/select` | Selects a draft (`{ resetScroll?: boolean }`, default `true`)                                                   |

In production (when `dist/client/index.html` exists), Express serves static
assets from `dist/client/` and falls back non-`/api/*`, non-`/ws` `GET` routes
(including `/` and `/display`) to `dist/client/index.html`.

## Pace calculation and CJK tokenization

Implemented in `src/shared/pace.ts`:

- **Tokenization**: `WORD_OR_CJK_REGEX` counts each individual CJK character
  (Hiragana/Katakana, CJK Unified Ideographs, Hangul) as one token alongside
  Latin/Unicode word tokens (preserving contractions and hyphenated words).
- **Short-script floor**: `effectiveWordCount(wordCount)` uses `Math.max(20, wordCount)`
  so very short test scripts do not scroll instantaneously.
- **WPM clamping**: All playback and Read Testing recommendations clamp to
  `40–320` WPM (fallback `135` WPM for non-finite values).
- **Read Testing metrics**: Enforces a minimum elapsed time of `0.5 s` and
  classifies raw WPM into five pace labels:
  - `< 105`: `Deliberate`
  - `105–127`: `Measured`
  - `128–154`: `Conversational`
  - `155–184`: `Brisk`
  - `>= 185`: `Rapid`

## Persistence and atomic JSON store

`TeleprompterStore` (`src/server/store.ts`) persists schema version `1` to
`DATA_FILE` (default `data/studio-state.json`):

```json
{
  "version": 1,
  "activeDraftId": "draft-welcome",
  "drafts": [],
  "display": {},
  "wordsPerMinute": 135
}
```

- **Atomic serialized writes**: Every `persist()` appends onto an internal
  `writeChain`, writes formatted JSON to a random `.tmp` sibling file, and
  atomically replaces the target with `fs.rename()`.
- **Non-empty draft invariant**: `drafts` always contains at least one draft.
  Deleting the final draft creates a blank `Untitled Speech` entry and selects
  it.
- **Corrupt or missing file recovery**: If the file does not exist (`ENOENT`) or
  fails `PersistedDataSchema` validation, the store falls back to clean starter
  drafts (`createStarterDrafts`) and writes a valid state file.
- **Live buffer vs. saved draft**: `script:live-update` updates the in-memory
  live buffer on `TeleprompterHub` immediately without rewriting disk on every
  keystroke; clicking **Save Draft** (`PATCH /api/drafts/:id`) or **Save Copy**
  (`POST /api/drafts/:id/copy`) persists the draft atomically.

[Technical reference](README.md) · [Documentation home](../README.md).
