# Architecture and protocol reference

This document describes the implemented architecture of LAN Teleprompter Studio:
how shared deterministic math, the Express + WebSocket server, atomic JSON
storage, and the React client keep controllers and displays synchronized over a
local network.

## Repository map

| Path                     | Responsibility                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `src/shared/protocol.ts` | Zod schemas and TypeScript types for drafts, display settings, playback state, WS/REST I/O                    |
| `src/shared/display.ts`  | Pure lines-per-screen typography math, legible minimum bounds, aspect-ratio/stage geometry, and scroll layout |
| `src/shared/playback.ts` | Deterministic progress interpolation, anchor rebasing, play/pause/manual/seek transitions                     |
| `src/shared/pace.ts`     | Word-length, syllable, script (Latin/CJK/RTL/Indic), number, and pause-aware pace analysis (`analyzeSpeech`)  |
| `src/shared/defaults.ts` | Default display settings, default playback state, calibration passages, starter drafts                        |
| `src/server/index.ts`    | CLI & standalone process entrypoint (`--port`, `--host`, `--data`, `--no-open`), port fallback, banner        |
| `src/server/cli.ts`      | Argument parsing (`node:util` `parseArgs`), OS user-data directory resolution, version/help formatting        |
| `src/server/assets.ts`   | Package-relative `dist/client` lookup and Node.js SEA embedded client asset loader                            |
| `src/server/browser.ts`  | Cross-platform default browser launcher (`cmd /c start`, `open`, `xdg-open`)                                  |
| `src/server/app.ts`      | Express app, REST endpoints (`/api/*`), static/embedded SPA serving, WS upgrade hook                          |
| `src/server/ws.ts`       | `TeleprompterHub`: client registry, validated message dispatch, snapshot broadcasting                         |
| `src/server/store.ts`    | `TeleprompterStore`: serialized atomic JSON persistence (`studio-state.json`)                                 |
| `src/server/network.ts`  | Non-internal IPv4 LAN interface discovery (private RFC 1918 ranges sorted first)                              |
| `src/client/`            | React 19 + Tailwind CSS v4 Studio (`/`) and Fullscreen Display (`/display`) UI and hooks                      |
| `tests/`                 | Vitest unit (`shared/`), store, CLI, asset & HTTP+WS integration (`server/`), and RTL UI (`client/`) tests    |
| `scripts/`               | CI & packaging helpers (`check-docs.mjs`, `smoke-server.mjs`, `build-standalone.mjs`, `smoke-standalone.mjs`) |

## Deterministic playback and LAN sync

Instead of streaming 60 Hz scroll coordinates across the network, the server
maintains a single authoritative `PlaybackState` anchor and broadcasts a full
`TeleprompterSnapshot` only on state transitions (play/pause, speed change,
seek, nudge, draft change, display change, or client connect/disconnect):

```text
progress(t) = clamp(anchorProgress + max(0, (t - anchorServerTimeMs) / 1000) * rate, 0, 1)
where rate  = clampWpm(wordsPerMinute) / 60 / max(18, analyzeSpeech(liveContent).weightedWords)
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

| `type`               | Payload fields                                                            | Server effect                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hello`              | `role: "controller" \| "display"`, `name?: string` (1–60)                 | Updates connected client metadata and broadcasts snapshot                                                                                                        |
| `ping`               | `clientSentAtMs: number`                                                  | Replies directly to sender with `pong` containing `serverTimeMs`                                                                                                 |
| `playback:set`       | `isPlaying?: boolean`, `manualMode?: boolean`, `wordsPerMinute?: 40..320` | Rebases anchor, updates playback, persists WPM if provided, broadcasts                                                                                           |
| `playback:seek`      | `progress: 0..1`, `pauseIfPlaying?: boolean`                              | Jumps anchor to `progress` (optionally pausing) and broadcasts                                                                                                   |
| `playback:nudge`     | `deltaProgress: -1..1`                                                    | Rebases anchor, shifts by `deltaProgress`, clamps `[0, 1]`, broadcasts                                                                                           |
| `playback:reset`     | _(none)_                                                                  | Resets progress to `0`, pauses playback, and broadcasts                                                                                                          |
| `display:update`     | `patch: Partial<DisplaySettings>`                                         | Validates & persists display settings patch, broadcasts snapshot                                                                                                 |
| `script:live-update` | `draftId: string`, `title: string` (≤160), `content: string`              | If `draftId` matches active draft, rebases anchor and updates live buffer                                                                                        |
| `draft:select`       | `draftId: string`, `resetScroll?: boolean` (default `true`)               | Selects persisted draft, activates its linked speaker (if any), loads live buffer, optionally resets scroll                                                      |
| `speaker:select`     | `speakerId: string`                                                       | Switches active speaker profile, auto-switches to that speaker's linked draft (remembering their last active draft) if present, applies pace/display, broadcasts |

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

| Method   | Path                       | Description                                                                                                                                   |
| -------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/health`              | Returns `{ ok: true, serverTimeMs, clientsCount }`                                                                                            |
| `GET`    | `/api/network`             | Returns `{ port, hostname, addresses[] }` with Studio and Display LAN URLs                                                                    |
| `GET`    | `/api/state`               | Returns the current `TeleprompterSnapshot`                                                                                                    |
| `GET`    | `/api/drafts`              | Returns `{ activeDraftId, drafts }`                                                                                                           |
| `POST`   | `/api/drafts`              | Creates a draft (`title`, `content`, optional `selectImmediately`, default `true`; resets scroll when selected)                               |
| `PATCH`  | `/api/drafts/:id`          | Updates `title` and/or `content`; syncs active live buffer without resetting scroll                                                           |
| `POST`   | `/api/drafts/:id/copy`     | Clones a draft with optional `title`, `content`, `selectImmediately` (auto-names `(Copy)`, `(Copy 2)`, ...)                                   |
| `DELETE` | `/api/drafts/:id`          | Deletes a draft; creates `Untitled Speech` if removing the final draft                                                                        |
| `POST`   | `/api/drafts/:id/select`   | Selects a draft (`{ resetScroll?: boolean }`, default `true`), activating its linked speaker if set                                           |
| `GET`    | `/api/speakers`            | Returns `{ activeSpeakerId, speakers }`                                                                                                       |
| `POST`   | `/api/speakers`            | Creates a speaker profile (`name`, optional `wordsPerMinute`, `display`, `copyFromSpeakerId`, `selectImmediately`)                            |
| `PATCH`  | `/api/speakers/:id`        | Updates a speaker profile's `name`, `wordsPerMinute`, and/or `display` settings                                                               |
| `DELETE` | `/api/speakers/:id`        | Deletes a speaker, clears `speakerId` on referencing drafts, and creates `Default Speaker` if none remain                                     |
| `POST`   | `/api/speakers/:id/select` | Activates a speaker profile, auto-switching to their linked draft (if any) and syncing pace, fonts, and display formatting across LAN clients |
| `GET`    | `/api/config/export`       | Downloads full studio configuration (`lan-teleprompter-config-YYYY-MM-DD.json`) with all speakers and drafts                                  |
| `POST`   | `/api/config/import`       | Validates (`StudioConfigImportSchema`, supporting v2 export/state and legacy v1) and restores full state                                      |

In production, `createTeleprompterServer()` serves the Studio SPA and assets
either directly from embedded Node.js Single Executable Application (`node:sea`)
assets (when running as a standalone binary) or from `dist/client/` resolved
relative to the installed server module (so global/`npx` installs work from any
working directory), falling back non-`/api/*`, non-`/ws` `GET` routes (including
`/` and `/display`) to `index.html`.

## Pace calculation and word-length modeling

Implemented in `src/shared/pace.ts`:

- **Tokenization**: `WORD_OR_CJK_REGEX` counts each individual CJK character
  (Hiragana/Katakana, CJK Unified Ideographs, Hangul) as one token alongside
  Latin/Unicode word tokens (preserving contractions and hyphenated words).
- **Weighted spoken units (`analyzeSpeech`)**: Rather than treating every raw
  word as identical duration, `estimateTokenWeight()` normalizes each token
  against a standard broadcast word baseline (~1.5 spoken syllables / ~5 Latin
  characters):
  - Latin words blend vowel-group syllable estimation
    (`estimateLatinSyllables`) with character length so short function words
    weigh `< 1.0` and long technical/compound words weigh `> 1.5–3.0+`.
  - CJK/Kana/Hangul characters weigh `1 / 1.5` (`~0.67` standard words per
    syllable); Arabic/Hebrew abjads and Indic/Thai scripts apply script-specific
    character-length weights.
  - Multi-digit numeric tokens scale with digit count (up to `4.5×`), and clause
    punctuation (`, ; : —`), sentence endings (`. ! ?`), and paragraph breaks
    add subtle pause weights.
- **Short-script floor**: `effectiveSpokenUnits(weightedWords)` uses
  `Math.max(18, weightedWords)` so very short test scripts do not scroll
  instantaneously.
- **WPM clamping**: All playback and Read Testing recommendations clamp to
  `40–320` WPM (fallback `135` WPM for non-finite values).
- **Read Testing metrics**: Evaluates the exact spoken prefix (`spokenTextRead`,
  sliced cleanly when clicking an early cutoff word) with a minimum elapsed time
  of `0.5 s`, reporting raw WPM, length-adjusted standardized WPM, characters
  per second, sample vs. active-script complexity multipliers, and five pace
  labels:
  - `< 105`: `Deliberate`
  - `105–127`: `Measured`
  - `128–154`: `Conversational`
  - `155–184`: `Brisk`
  - `>= 185`: `Rapid`

## Offline multilanguage typography and display settings

`DisplaySettingsSchema` (`src/shared/protocol.ts`) persists and synchronizes
display typography across LAN peers:

- **`linesPerScreen`**: Resolution-independent text sizing (`2–24`, default
  `6`) computed in `src/shared/display.ts` as
  `fontSize = stageHeight / (linesPerScreen * lineHeight)`. Because typography
  scales directly with viewport height rather than raw CSS pixels, 1080p, 1440p,
  4K, and DPI-scaled displays show the same physical text proportions and line
  count. `computeMinLinesPerScreen()` enforces a deterministic floor (based on
  aspect ratio, `horizontalPaddingPct`, and `lineHeight`) inside
  `DisplaySettingsSchema` so every allowed configuration fits at least ~1
  average word per line without shredding words mid-word; switching to narrower
  aspect ratios, widening margins, or tightening line spacing automatically
  clamps `linesPerScreen` up to this floor, and `DisplayControls` reflects it
  with dynamic slider/input bounds, disabled presets, and an inline hint. Legacy
  `fontSizePx` configs are migrated automatically on load/import.
- **`aspectRatio`** (`"16:9"`, `"16:10"`, `"4:3"`, `"21:9"`, `"9:16"`, `"3:4"`,
  or `"custom"` with `customAspectWidth` / `customAspectHeight`): Drives the
  shared aspect-locked virtual stage (`TeleprompterStage`) rendered by both the
  Studio right-hand preview (`StudioPreviewPane`) and the dedicated `/display`
  screen (`DisplayPage`). Both render the exact same `1080`-tall virtual stage
  uniformly scaled to fit their container (edge-to-edge on matching `/display`
  monitors, or cleanly letterboxed/pillarboxed on mismatched screens) so line
  wraps, margins (`2–28%`), side anchors, mirroring, fade depth, and scroll
  position stay identical between preview and display.
- **Controller-only Studio preview crop continuation**: When the active display
  configuration fits a limited number of words on screen
  (`shouldShowPreviewContext`, e.g., large text / low `linesPerScreen` or
  portrait `9:16` / `3:4` frames), `StudioPreviewPane` enables
  `showOverflowContext` on `TeleprompterStage`, auto-scaling the preview frame
  via `computePreviewContextLines` to reserve ~2–4 faded, unmirrored script
  lines both above and below the crop window at the exact same scale, width,
  margins, and scroll offset (`computeCanvasVerticalLayout`). A complementary
  edge-fade bridge eliminates blackout gaps across the crop border when
  unmirrored while keeping `TeleprompterCanvas` identical to `/display`, hides
  the outer bleed automatically when plenty of words fit on screen, and never
  renders it on `/display`.
- **`fontFamily`**: `"system-sans"` (`IBM Plex Sans`), `"hyperlegible"`
  (`Atkinson Hyperlegible Next Variable`), `"cjk-sans"` (native CJK optical
  stack with `line-break: strict`), `"editorial-serif"` (`Source Serif 4
Variable`), or `"mono-cue"` (`IBM Plex Mono`). Webfont WOFF2 subsets are
  bundled via `@fontsource` into `dist/client/assets/` for offline LAN use,
  while `Inter Variable` and `IBM Plex Mono` style the Studio chrome.
- **`textDirection`**: `"auto"`, `"ltr"`, or `"rtl"` applied per paragraph on
  the teleprompter canvas, script editor, and Read Testing modal.
- **Side anchors & edge fade**: `TeleprompterCanvas` renders proportionally
  scaled left/right side anchor triangles aligned to the target line midpoint
  without shading over the text, paired with adjustable top and bottom edge fade
  (`fadeDepthPct`, `0–42%`).

## Persistence and atomic JSON store

`TeleprompterStore` (`src/server/store.ts`) persists schema version `2` to
`DATA_FILE` (default `data/studio-state.json`), storing pace (`wordsPerMinute`),
fonts, and display formatting independently for every speaker profile:

```json
{
  "version": 2,
  "activeSpeakerId": "speaker-default",
  "activeDraftId": "draft-welcome",
  "speakers": [
    {
      "id": "speaker-default",
      "name": "Default Speaker",
      "wordsPerMinute": 135,
      "display": {},
      "createdAt": "...",
      "updatedAt": "..."
    }
  ],
  "drafts": []
}
```

- **Automatic v1 → v2 migration**: Loading an existing version `1` file
  migrates its `wordsPerMinute` and `display` settings into a `Default Speaker`
  profile while preserving all drafts, then re-persists atomically.
- **Per-speaker persistence**: `playback:set` (when `wordsPerMinute` is set) and
  `display:update` persist directly onto the active speaker profile. Selecting a
  speaker or selecting a draft linked via `speakerId` broadcasts that speaker's
  saved pace, font, and formatting to all connected LAN clients.
- **Configuration export & import**: `GET /api/config/export` produces a
  validated `StudioConfigExport` JSON file (`format: "lan-teleprompter-config"`,
  `version: 2`, `exportedAt`, `activeSpeakerId`, `activeDraftId`, `speakers`,
  `drafts`). `POST /api/config/import` validates and atomically restores an
  exported file (or legacy v1 state file) and broadcasts the new snapshot.
- **Atomic serialized writes**: Every `persist()` appends onto an internal
  `writeChain`, writes formatted JSON to a random `.tmp` sibling file, and
  atomically replaces the target with `fs.rename()`.
- **Non-empty invariants**: Both `speakers` and `drafts` always contain at least
  one entry. Deleting the final speaker creates a `Default Speaker`; deleting
  the final draft creates a blank `Untitled Speech` entry.
- **Corrupt or missing file recovery**: If the file does not exist (`ENOENT`) or
  fails schema validation, the store falls back to clean starter speakers and
  drafts (`createStarterSpeakers`, `createStarterDrafts`) and writes a valid
  state file.
- **Live buffer vs. saved draft**: `script:live-update` updates the in-memory
  live buffer on `TeleprompterHub` immediately without rewriting disk on every
  keystroke; clicking **Save Draft** (`PATCH /api/drafts/:id`) or **Save Copy**
  (`POST /api/drafts/:id/copy`) persists the draft atomically.

[Technical reference](README.md) · [Documentation home](../README.md).
