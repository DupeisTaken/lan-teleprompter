# LAN setup and usage guide

This guide covers launching LAN Teleprompter Studio on a host computer,
connecting controllers and displays on the same local network, calibrating
speaking speed, and troubleshooting common LAN issues.

## Starting the host server

Choose whichever launch method best fits your machine:

### Option 1: Standalone executable (no Git or Node.js required)

1. Download the release archive for your platform (`win32-x64.zip`, `darwin-arm64.tar.gz`, `darwin-x64.tar.gz`, `linux-x64.tar.gz`, or `linux-arm64.tar.gz`) from [GitHub Releases](https://github.com/DupeisTaken/lan-teleprompter/releases).
2. Extract the archive and launch `lan-teleprompter.exe` (Windows) or `./lan-teleprompter` (macOS/Linux).
3. The server starts with the Studio UI and offline fonts embedded inside the executable, automatically tries ports `3000–3010` if `3000` is busy, prints all discovered LAN URLs, and opens `http://localhost:<port>/` in your default browser.

> **First-run OS prompts:** Release binaries are currently unsigned. On Windows SmartScreen, choose **More info → Run anyway**. On macOS Gatekeeper, right-click the binary and choose **Open** (or remove the quarantine attribute with `xattr -d com.apple.quarantine ./lan-teleprompter`).

### Option 2: Running from source

Install dependencies once with Node.js 22+:

```bash
npm ci
```

#### Production mode (recommended for live sessions from source)

Build and launch the single-port server:

```bash
npm run preview
```

Or build once and start whenever needed:

```bash
npm run build
npm start
```

By default, the server binds to `0.0.0.0:3000` and serves the Studio UI (`/`),
the Fullscreen Display (`/display`), the REST API (`/api/*`), and the WebSocket
hub (`/ws`) on the same port.

#### Development mode

```bash
npm run dev
```

Development mode starts two concurrent processes:

- **Express + WebSocket server** on `http://0.0.0.0:3000` (`npm run dev:server`)
- **Vite dev server** on `http://0.0.0.0:5173` (`npm run dev:client`), proxying
  `/api` and `/ws` to `127.0.0.1:3000`.

### CLI options and environment variables

| CLI flag             | Environment variable | Default                                                      | Purpose                                                                             |
| -------------------- | -------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `-p, --port <num>`   | `PORT`               | `3000` (falls back to `3001–3010` when unspecified & busy)   | TCP port for HTTP and WebSocket connections                                         |
| `-H, --host <addr>`  | `HOST`               | `0.0.0.0`                                                    | Bind interface (`0.0.0.0` exposes LAN access; `127.0.0.1` restricts to localhost)   |
| `-d, --data <path>`  | `DATA_FILE`          | OS user-data directory (or `data/studio-state.json` in repo) | Path to the persisted speech drafts, WPM, and display state                         |
| `--open / --no-open` | `OPEN_BROWSER`       | Auto-open in interactive terminals (`false` in CI)           | Open Studio in the default browser on startup (`NO_OPEN=1` also disables auto-open) |
| `-v, --version`      | —                    | —                                                            | Print application version and exit                                                  |
| `-h, --help`         | —                    | —                                                            | Print CLI usage help and exit                                                       |

When run as a standalone executable without `--data` / `DATA_FILE`, drafts and
display settings are saved in the standard OS user-data directory so updating
the app preserves your scripts:

- **Windows**: `%LOCALAPPDATA%\lan-teleprompter\studio-state.json`
- **macOS**: `~/Library/Application Support/lan-teleprompter/studio-state.json`
- **Linux**: `${XDG_DATA_HOME:-~/.local/share}/lan-teleprompter/studio-state.json`

On startup, the server prints the active data file path, localhost URLs, and
every discovered non-internal IPv4 LAN address to the terminal.

## Connecting LAN devices

1. Make sure the host machine and every phone, tablet, or display computer are
   connected to the **same local Wi-Fi or Ethernet subnet**.
2. Open the Studio UI on the host (`http://localhost:3000/` in production or
   `http://localhost:5173/` in dev) and click **LAN Connect** in the top bar.
3. Choose the target device role:
   - **Remote Controller (`/`)** — Full Studio control panel + live preview.
   - **Fullscreen Display (`/display`)** — Clean teleprompter screen with an
     auto-hiding HUD.
4. If the host has multiple network adapters (for example Wi-Fi plus Ethernet or
   a VPN adapter), select the adapter whose IPv4 address matches your studio
   Wi-Fi network.
5. Scan the QR code from a phone or tablet, or copy and open the URL on another
   computer. Connected clients appear immediately under **Connected Devices**
   with their detected device name and role (`controller` or `display`).

## Studio workspace (`/`)

The Studio workspace uses a two-section layout: the **Control Panel** on the
left and the **Live Teleprompter Preview** on the right. Use the top bar layout
toggle to swap left/right panes for left-handed or dual-monitor setups.

### Speaker profiles and full configuration export

Every speaker can keep their own saved pace, font, and formatting settings:

- **Speaker selector (top of Control Panel)** — Switch between speakers, add a
  new speaker, duplicate an existing speaker (preserving mirror/font/pace
  preferences), rename, or delete speakers.
- **Automatic per-speaker saving** — Changing scrolling speed (`WPM`), applying
  a **Read Testing** result, or updating any **Display & Fonts** setting (font
  family, text direction, size, line spacing, margins, edge fade, anchor height,
  side anchors, mirror X/Y, or theme) automatically saves to the active speaker
  and syncs across all LAN displays.
- **Draft Speaker linking** — In **Script & Drafts**, set **Draft Speaker** to
  link a script to a specific speaker (or leave it on **Follow active speaker**).
  New and imported drafts automatically link to the currently active speaker.
  Switching either the **Speaker** selector at the top or selecting a linked
  draft keeps the top speaker selector, right live preview, and script editor in
  sync (remembering each speaker's most recent draft and applying their saved
  pace, fonts, and formatting). If you switch to a speaker who has no linked
  draft yet while viewing another speaker's script, quick actions let you link
  the current draft or start a new draft for them in one click.
- **Export Config / Import (top bar)** — Click **Export Config** to download a
  portable `lan-teleprompter-config-YYYY-MM-DD.json` file containing every
  speaker profile (pace, fonts, and formatting), all speech drafts, and active
  selections. Click **Import** to restore a saved configuration file across all
  connected LAN screens.

### Playback and scrolling

- **Auto-Scroll / Pause** (or `Space` when focus is outside text inputs) —
  Starts or pauses synchronized playback across all connected screens. Starting
  playback when already at the end (`>= 99.9%`) restarts cleanly from the top.
- **Manual** — Pauses auto-scroll and switches into manual scroll mode. You can
  also scrub directly at any time via the **Manual Scroll Position** slider, the
  **Up / Down** nudge buttons (±6%), or by dragging / using the mouse wheel
  directly over the teleprompter preview or `/display` canvas.
- **Line & screen stepping** (when focus is outside text inputs and modals) —
  Press `Enter` to advance by **1 line** (`Shift+Enter` moves back 1 line) or
  `Ctrl+Enter` / `Cmd+Enter` to jump to the **next screen** (`Ctrl+Shift+Enter`
  / `Cmd+Shift+Enter` moves back 1 screen), synchronized across all connected
  displays.
- **Top** — Resets scroll progress to `0%` and pauses playback.
- **Scrolling Speed (WPM)** — Range `40–320` WPM (default `135` WPM) with `±5`
  stepper buttons, a continuous slider, and four presets: **Slow (100)**,
  **Natural (135)**, **Brisk (165)**, and **Fast (200)**.

### Read Testing — Auto-Calculate Pace

Click **Open Read Testing** in the Control Panel to calibrate scroll speed to a
speaker's natural reading rhythm:

1. Select a passage source:
   - **Current Draft Excerpt** (`~50w`, `~80w`, or `~120w`, preferring clean
     sentence boundaries)
   - **Sample Passages** (built-in Keynote Delivery, Technical Briefing, or
     Conversational Story passages)
   - **Custom Text** (paste any paragraph, including mixed English and CJK text)
2. Optionally enable **3-2-1 Countdown**.
3. Click **Start Reading Aloud**, read at a comfortable pace, and click
   **Finish Reading & Calculate Pace** when done.
4. If you stopped partway through the passage, click the last word you spoke
   (either while reading to stop immediately, or on the result screen to refine
   the cutoff word).
5. Click **Apply \<N\> WPM to Teleprompter** to broadcast the calibrated speed
   to every connected device, or run multiple tests (up to 5 stored in session
   history) and click **Apply Average**.

### Speech drafts and Save Copy

- **Live Sync vs. Edit Offline** — When **Live Sync** is on (default), title and
  script edits stream to all connected screens after a 120 ms debounce while
  preserving the current reading anchor. Switch to **Edit Offline** to revise
  privately and click **Push Live** when ready.
- **Save Draft** — Persists changes to the active draft in `data/studio-state.json`.
- **Save Copy** — Creates a separate named copy (defaulting to
  `<Title> (Copy)`, incrementing to `(Copy 2)`, `(Copy 3)`, etc.) with your
  current editor text while keeping the original draft intact.
- **New / Import / Export / Delete** — Create a blank draft, import `.txt` or
  `.md` files as new drafts, download the current script as `.txt`, or delete a
  draft (deleting the final draft creates a clean `Untitled Speech` placeholder).

### Display, fade, and mirror settings

All display settings sync live across connected clients and persist to disk:

- **Lines per Screen**: `2–24` lines with decimal precision (`0.1` slider step,
  direct decimal input such as `4.25`, default `6`, presets `3 / 4 / 5 / 6 / 8 / 12`)
  — sizes text automatically relative to screen height so 1080p, 1440p, and 4K
  displays render the exact same number of lines and physical text scale (for a
  27" screen at 7–8 m, `3.5–5` lines per screen fills the display cleanly). A
  dynamic minimum prevents configurations that would fit fewer than ~1 word per
  line on average (for example, narrow `9:16` frames or wide side margins with
  very large text), automatically clamping `Lines per Screen` and disabling
  presets below the legible floor with an explanatory hint.
- **Screen Aspect Ratio**: `16:9` (default), `16:10`, `4:3`, `21:9`, `9:16`,
  `3:4`, or `Custom` (`W:H`) — shapes both the Studio right-hand preview and the
  dedicated `/display` screen to the same virtual stage with identical line
  breaks, margins, anchors, and scroll position (fitting edge-to-edge on
  matching monitors or cleanly letterboxing/pillarboxing on mismatched screens).
  When a configuration fits only a limited number of words on screen (such as
  very large text or portrait `9:16` / `3:4` layouts), the Studio preview
  automatically scales the crop frame to reveal ~2–4 faded, unmirrored lines of
  script both above and below the preview frame so it acts like a continuous
  crop window over the teleprompter; this outer bleed is never shown on
  `/display` and hides automatically when plenty of words already fit on screen.
- **Line Spacing**: `1.05–2.20` (default `1.35`)
- **Side Margins**: `2–28%` (default `5%`) — text spans the full display width
  minus your chosen side margins
- **Top & Bottom Edge Fade**: `0–42%` (default `18%`) — softens lines entering
  and leaving the reading viewport
- **Mirror X / Mirror Y**: Flips the script horizontally or vertically for
  beam-splitter teleprompter glass (vertical mirror also inverts drag/wheel
  scroll direction so gestures remain natural)
- **Side Anchors**: Toggles the proportionally scaled side chevrons (`▸` / `◂`)
  aligned to the active reading line
- **Themes**: **Studio Black** (`studio-dark`), **Paper Light** (`paper-light`),
  and **Amber Contrast** (`amber-contrast`)

## Fullscreen Display (`/display`)

Open `/display` on a dedicated tablet, laptop, or teleprompter monitor.

- **Auto-hiding HUD**: Moving the mouse or touching the screen reveals a compact
  top bar (Studio back link, live WPM & RTT latency, Play/Pause, Reset,
  Horizontal Mirror, Fullscreen toggle), which fades out after 2.6 seconds.
- **Screen Wake Lock**: Automatically requests `navigator.wakeLock` to prevent
  the display from sleeping while visible (subject to browser HTTPS/LAN policy).
- **Direct touch & wheel scrub**: Drag vertically or scroll with a wheel on the
  display canvas to adjust position in sync with all other clients.

### Display keyboard and clicker shortcuts

| Key                               | Action                                        |
| --------------------------------- | --------------------------------------------- |
| `Space`                           | Play / Pause synchronized auto-scroll         |
| `Enter` / `Shift+Enter`           | Move forward / backward by 1 line             |
| `Ctrl+Enter` / `Ctrl+Shift+Enter` | Move to next / previous screen (`Cmd` on Mac) |
| `ArrowUp`                         | Nudge script up (`-4%`)                       |
| `ArrowDown`                       | Nudge script down (`+4%`)                     |
| `ArrowRight`                      | Increase scrolling speed by `+5` WPM          |
| `ArrowLeft`                       | Decrease scrolling speed by `-5` WPM          |
| `R`                               | Reset script to top (`0%`) and pause          |
| `M`                               | Toggle horizontal mirror (`Mirror X`)         |
| `F`                               | Toggle browser fullscreen mode                |

## Troubleshooting

- **Other LAN devices cannot load the page**
  - Confirm both devices are on the same Wi-Fi/subnet and that your Wi-Fi router
    does not have **AP/Client Isolation** enabled (common on guest/conference
    networks).
  - Allow inbound TCP traffic on `PORT` (default `3000`, or `5173` in dev mode)
    in Windows Defender Firewall or macOS Firewall.
  - If multiple network interfaces appear in **LAN Connect**, pick the private
    LAN IPv4 address (`192.168.x.x`, `10.x.x.x`, or `172.16–31.x.x`) rather than
    a virtual/VPN adapter.
- **Copy URL button or Wake Lock does not activate on a LAN phone/tablet**
  - Browsers restrict `navigator.clipboard` and `navigator.wakeLock` on plain
    `http://` non-localhost origins. Select and copy the URL manually from the
    code box, or adjust the tablet's auto-lock timeout before going live.
- **Corrupted or unwanted saved drafts**
  - Stop the server and remove or back up `data/studio-state.json` (or the file
    pointed to by `DATA_FILE`). On next start, the server initializes clean
    starter drafts automatically.

[User and operator guides](README.md) · [Documentation home](../README.md).
