#!/usr/bin/env bash
# install.sh — StreamLaunch for Stremio
# Registers the stremio-player:// custom protocol handler on Linux.
#
# What this script does:
#   1. Checks that required dependencies are installed.
#   2. Copies the Python handler to ~/.local/bin/
#   3. Creates a .desktop file so the OS knows to run the handler
#      for any stremio-player:// URI.
#   4. Registers the MIME type with xdg-mime and verifies registration.
#
# Requirements: Python 3.10+, busctl (systemd), xdg-utils, and at least one of:
#   mpv (+ mpv-mpris plugin), vlc, haruna, celluloid
#
# Fixes applied:
#   P2-4 / L7: Dependency checks added; xdg-mime result verified.
#   R1 #17    : Handler backup created if a modified local copy exists.
#   L3        : ~/.local/bin PATH warning added.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HANDLER_SRC="$SCRIPT_DIR/stremio-player-handler"
HANDLER_DEST="$HOME/.local/bin/stremio-player-handler"
APPS_DIR="$HOME/.local/share/applications"
DESKTOP_FILE="$APPS_DIR/stremio-player-handler.desktop"

echo ""
echo "  ▶ StreamLaunch for Stremio — Installer"
echo "  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

# ── 0. Dependency checks ──────────────────────────────────────────────────────
echo ""
echo "  [0/4] Checking dependencies ..."

MISSING=()

# Python 3.10+ required for type-hint syntax used in the handler
if command -v python3 >/dev/null 2>&1; then
  PY_VER=$(python3 -c 'import sys; print(sys.version_info.major * 100 + sys.version_info.minor)')
  if [ "$PY_VER" -lt 310 ]; then
    ACTUAL_VER=$(python3 --version 2>&1)
    echo "  ⚠  WARNING: Python 3.10+ is required; found $ACTUAL_VER"
    echo "     The handler may fail with a TypeError on older versions."
    echo "     Consider upgrading Python or installing python3.10."
  else
    echo "  ✓  python3 ($(python3 --version 2>&1))"
  fi
else
  MISSING+=("python3 (required for the protocol handler)")
fi

# busctl — part of systemd-utils, needed for MPRIS/D-Bus
if command -v busctl >/dev/null 2>&1; then
  echo "  ✓  busctl"
else
  MISSING+=("busctl (install systemd-utils or libsystemd-dev)")
fi

# xdg-mime — needed for MIME type registration
if command -v xdg-mime >/dev/null 2>&1; then
  echo "  ✓  xdg-mime"
else
  MISSING+=("xdg-mime (install xdg-utils)")
fi

# At least one media player must be installed
PLAYER_FOUND=false
for player in mpv vlc haruna celluloid; do
  if command -v "$player" >/dev/null 2>&1; then
    echo "  ✓  media player: $player"
    PLAYER_FOUND=true
    break
  fi
done
if [ "$PLAYER_FOUND" = false ]; then
  MISSING+=("media player: install at least one of mpv, vlc, haruna, or celluloid")
fi

if [ ${#MISSING[@]} -gt 0 ]; then
  echo ""
  echo "  ❌ Installation aborted — missing dependencies:"
  for dep in "${MISSING[@]}"; do
    echo "     • $dep"
  done
  echo ""
  exit 1
fi

# ── 1. Copy handler ──────────────────────────────────────────────────────────
echo ""
echo "  [1/4] Installing handler to $HANDLER_DEST ..."
mkdir -p "$HOME/.local/bin"

# Backup existing handler if it was locally modified (R1 #17)
if [ -f "$HANDLER_DEST" ]; then
  if ! diff -q "$HANDLER_SRC" "$HANDLER_DEST" >/dev/null 2>&1; then
    BACKUP="${HANDLER_DEST}.backup.$(date +%Y%m%d%H%M%S)"
    cp "$HANDLER_DEST" "$BACKUP"
    echo "  ℹ  Existing handler differs from repo version — backup saved to:"
    echo "     $BACKUP"
  fi
fi

cp "$HANDLER_SRC" "$HANDLER_DEST"
chmod +x "$HANDLER_DEST"

# ── 2. Write .desktop file ───────────────────────────────────────────────────
echo "  [2/4] Creating .desktop entry ..."
mkdir -p "$APPS_DIR"

# Remove any stale desktop files from previous install paths (R2 L8)
if [ -f "$DESKTOP_FILE" ]; then
  OLD_EXEC=$(grep '^Exec=' "$DESKTOP_FILE" | head -1 | cut -d= -f2- | awk '{print $1}')
  if [ -n "$OLD_EXEC" ] && [ "$OLD_EXEC" != "$HANDLER_DEST" ]; then
    echo "  ℹ  Removing stale desktop file (different Exec path: $OLD_EXEC)"
    rm -f "$DESKTOP_FILE"
  fi
fi

cat > "$DESKTOP_FILE" <<EOF
[Desktop Entry]
Type=Application
Name=StreamLaunch for Stremio
Comment=Launch Stremio Web streams in a native Linux media player
Exec=$HANDLER_DEST %u
MimeType=x-scheme-handler/stremio-player;
NoDisplay=true
Terminal=false
Categories=Video;Player;
EOF

# ── 3. Register MIME type ────────────────────────────────────────────────────
echo "  [3/4] Registering stremio-player:// protocol ..."
update-desktop-database "$APPS_DIR" 2>/dev/null || true

if ! xdg-mime default stremio-player-handler.desktop x-scheme-handler/stremio-player; then
  echo ""
  echo "  ⚠  WARNING: xdg-mime registration command failed."
  echo "     You may need to register manually:"
  echo "     xdg-mime default stremio-player-handler.desktop x-scheme-handler/stremio-player"
fi

# ── 4. Verify registration ────────────────────────────────────────────────────
echo "  [4/4] Verifying protocol registration ..."
REGISTERED=$(xdg-mime query default x-scheme-handler/stremio-player 2>/dev/null || true)
if echo "$REGISTERED" | grep -q "stremio-player-handler"; then
  echo "  ✓  Protocol registered: stremio-player:// → $REGISTERED"
else
  echo ""
  echo "  ⚠  WARNING: Could not verify protocol registration."
  echo "     xdg-mime query returned: '${REGISTERED:-<empty>}'"
  echo "     Try logging out and back in, or run:"
  echo "     xdg-mime default stremio-player-handler.desktop x-scheme-handler/stremio-player"
fi

# ── PATH check ────────────────────────────────────────────────────────────────
if ! echo "$PATH" | grep -q "$HOME/.local/bin"; then
  echo ""
  echo "  ℹ  NOTE: ~/.local/bin is not in your PATH."
  echo "     The handler will still work via the .desktop file, but you won't"
  echo "     be able to invoke it directly from the terminal."
  echo "     Add this to your ~/.bashrc or ~/.profile:"
  echo "     export PATH=\"\$HOME/.local/bin:\$PATH\""
fi

echo ""
echo "  ✅ Installation complete!"
echo ""
echo "  Next steps:"
echo "    1. Load the Chrome extension from: $SCRIPT_DIR/stremio-celluloid-extension/"
echo "       (chrome://extensions → Enable Developer Mode → Load unpacked)"
echo "    2. Click the extension icon in the toolbar → Options → choose your player."
echo "    3. Open https://web.stremio.com and click Play on any title."
echo ""
echo "  ⚠  mpv users: Make sure the mpv-mpris plugin is installed."
echo "     (e.g. sudo apt install mpv-mpris  or  paru -S mpv-mpris)"
echo ""
