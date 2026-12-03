# LAN Teleprompter Studio

Real-time LAN-controlled teleprompter studio built as a single-package TypeScript full-stack application. Run one lightweight host on a laptop or studio machine and control scrolling speed, manual scrub position, live script edits, and display formatting from any phone, tablet, or browser on the same local Wi-Fi or Ethernet network.

## Highlights

- **Two-section Studio workspace (`/`)** — Architectural split-pane with a left control rail (pinned playback speed, manual scrolling, Pace Test trigger, and segmented **Script & Drafts** / **Display & Fonts** tabs) paired with a live teleprompter preview featuring unshaded side anchors and top/bottom row edge fade.
- **Dedicated fullscreen display (`/display`)** — Distraction-free presenter view with an auto-hiding HUD, Screen Wake Lock support, drag/wheel scrubbing, and keyboard or presenter-clicker shortcuts.
- **Offline multilanguage typography** — Self-hosted `@fontsource` WOFF2 bundles (`Inter Variable`, `IBM Plex Sans`, `IBM Plex Mono`, `Atkinson Hyperlegible Next`, `Source Serif 4`) with OS-native CJK, Arabic/Hebrew, Cyrillic, Greek, Devanagari, and Thai fallbacks plus `Auto` / `LTR` / `RTL` direction control.
- **Smooth LAN synchronization** — Broadcasts lightweight playback timing anchors over WebSocket (`/ws`) and interpolates locally at 60 fps (`requestAnimationFrame`) with continuous RTT-based clock-offset smoothing.
- **Per-speaker profiles & configuration export** — Save independent scrolling pace (WPM), multilanguage fonts, and display formatting for every speaker, optionally link drafts to speakers, and export or import the entire studio configuration as a portable JSON file (`Export Config` / `Import`).
- **Speech drafts with Save Copy** — Live-sync edits to all screens as you type (or uncheck **Live sync** + click **Push**), save named copies without overwriting originals, and import/export `.txt` or `.md` scripts. Persisted atomically to `data/studio-state.json`.
- **Word-length-calibrated Read Testing** — Time an aloud excerpt (from the active draft, built-in calibration passages, or custom text), optionally click the exact word where you stopped, average across multiple runs, and apply length-, syllable-, number-, and pause-adjusted standardized WPM across all connected screens.
- **Instant LAN Connect** — Discovers local IPv4 interfaces automatically and renders scannable QR codes for both Controller (`/`) and Display (`/display`) URLs.

## Quick start

### 1. Standalone download (no Git or Node.js required)

Download the archive for Windows, macOS, or Linux from [GitHub Releases](https://github.com/DupeisTaken/lan-teleprompter/releases), extract it, and run `lan-teleprompter.exe` (Windows) or `./lan-teleprompter` (macOS/Linux). The server starts with all Studio assets and offline fonts bundled inside, automatically picks a free port if `3000` is busy, and opens `http://localhost:3000/` in your default browser.

### 2. Run via CLI (`npx`, requires Node.js 22+)

```bash
npx lan-teleprompter
```

Or install globally once:

```bash
npm install -g lan-teleprompter
lan-teleprompter
```

### 3. Run from source (development / contributing)

Requires Node.js 22+ (matching CI):

```bash
npm ci
npm run dev
```

In development, Vite serves the client on `http://localhost:5173` (bound with `--host` for LAN access) and proxies `/api` and `/ws` to the Express server on `http://127.0.0.1:3000`.

To build and run the single-port production server (default `http://0.0.0.0:3000`):

```bash
npm run preview
```

Or separately:

```bash
npm run build
npm start
```

To build a single-file standalone executable for your current OS/architecture:

```bash
npm run build:standalone
```

### CLI options & environment variables

| CLI flag             | Env variable   | Default                                                      | Purpose                                                                    |
| -------------------- | -------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `-p, --port <num>`   | `PORT`         | `3000` (auto-increments `3001–3010` if busy when unset)      | HTTP/WebSocket listen port                                                 |
| `-H, --host <addr>`  | `HOST`         | `0.0.0.0`                                                    | Network interface bind address (`127.0.0.1` for local-only)                |
| `-d, --data <path>`  | `DATA_FILE`    | OS user-data dir (or `data/studio-state.json` in a checkout) | Path to persisted drafts and display settings                              |
| `--open / --no-open` | `OPEN_BROWSER` | Auto-open in interactive terminals (off in CI)               | Open Studio in your default browser on startup (`NO_OPEN=1` also disables) |
| `-v, --version`      | —              | —                                                            | Print version and exit                                                     |
| `-h, --help`         | —              | —                                                            | Show CLI help and exit                                                     |

## Documentation

Start with the **[documentation hub](docs/README.md)** to find the guide for your task.

| I want to…                                                       | Read…                                                                                             |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Set up LAN devices, use Studio / Display, and troubleshoot Wi-Fi | [LAN setup and usage guide](docs/guides/lan-setup.md)                                             |
| Understand the sync engine, WebSocket/REST protocol, and storage | [Architecture and protocol reference](docs/reference/architecture.md)                             |
| Start a fresh contributor or coding agent session                | [First-pass reading route](docs/contributing/README.md#first-pass-for-a-new-contributor-or-agent) |
| Run local verification checks and understand CI / branch rules   | [Verification and CI guide](docs/contributing/verification.md)                                    |
| Prepare a pull request and understand PR size labels             | [Pull requests](docs/contributing/pull-requests.md)                                               |
| Report a bug, request an enhancement, or propose a feature       | [Issue conventions](docs/contributing/issues.md)                                                  |

## Tech stack

- **Shared**: TypeScript, Zod schemas (`src/shared/`)
- **Server**: Node.js 22, Express 5, `ws`, atomic JSON file store (`src/server/`)
- **Client**: React 19, Vite 6, Tailwind CSS v4, `@fontsource` self-hosted fonts, `lucide-react`, `qrcode` (`src/client/`)
- **Testing & Quality**: Vitest, React Testing Library, ESLint 9, TypeScript strict mode, Prettier
