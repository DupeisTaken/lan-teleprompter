#!/bin/bash
# Double-click launcher for macOS (Finder runs .command files in Terminal).
# Installs dependencies on first run, rebuilds when sources change, seeds a
# local preset configuration when no studio data exists yet, then opens the
# Studio. Close the Terminal window to stop the server.
cd "$(dirname "$0")" || exit 1
PORT="${PORT:-3000}"
printf '\033]0;LAN Teleprompter\007'
clear

# Finder does not load shell profiles, so look for nvm / Homebrew installs.
if ! command -v node >/dev/null 2>&1; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  # shellcheck disable=SC1091
  [ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh" >/dev/null 2>&1
fi
for dir in /opt/homebrew/bin /usr/local/bin; do
  if ! command -v node >/dev/null 2>&1 && [ -x "$dir/node" ]; then
    export PATH="$dir:$PATH"
  fi
done
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22+ was not found. Install it from https://nodejs.org and try again."
  read -n 1 -s -r -p "Press any key to close…"
  exit 1
fi

if curl -s -m 1 "http://localhost:$PORT/api/health" >/dev/null 2>&1; then
  echo "LAN Teleprompter is already running — opening the Studio."
  open "http://localhost:$PORT/"
  sleep 1
  exit 0
fi

fail() {
  echo
  read -n 1 -s -r -p "$1 Press any key to close…"
  exit 1
}

if [ ! -d node_modules ]; then
  echo "First run: installing dependencies (about a minute)…"
  npm ci --no-audit --no-fund || fail "Dependency install failed."
fi
SERVER_ENTRY="dist/server/server/index.js"
if [ ! -f "$SERVER_ENTRY" ] ||
  [ -n "$(find src index.html package.json -newer "$SERVER_ENTRY" 2>/dev/null | head -1)" ]; then
  echo "Building…"
  npm run build >/dev/null || fail "Build failed."
fi

# Seed studio data from a local preset (PRESET, or the first presets/*.json).
# Existing data is never overwritten. presets/ is ignored by git.
if [ ! -f data/studio-state.json ]; then
  if [ -z "${PRESET:-}" ]; then
    PRESET="$(find presets -maxdepth 1 -name '*.json' 2>/dev/null | sort | head -1)"
  fi
  if [ -n "${PRESET:-}" ] && [ -f "$PRESET" ]; then
    echo "Loading preset: $PRESET"
    mkdir -p data && cp "$PRESET" data/studio-state.json
  fi
fi

echo "Close this window to stop the teleprompter."
(sleep 1.5 && open "http://localhost:$PORT/") &
PORT="$PORT" node "$SERVER_ENTRY"
fail "Server stopped."
