#!/usr/bin/env bash
# uninstall.sh — StreamLaunch for Stremio
# Removes the protocol handler and .desktop entry.

set -euo pipefail

HANDLER="$HOME/.local/bin/stremio-player-handler"
DESKTOP="$HOME/.local/share/applications/stremio-player-handler.desktop"

echo ""
echo "  ✖ StreamLaunch for Stremio — Uninstaller"
echo "  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

[ -f "$HANDLER" ] && rm "$HANDLER" && echo "  Removed: $HANDLER"
[ -f "$DESKTOP" ] && rm "$DESKTOP" && echo "  Removed: $DESKTOP"

update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
xdg-mime default '' x-scheme-handler/stremio-player 2>/dev/null || true

LOG_FILE="$HOME/.local/share/stremio-player-handler/handler.log"
[ -f "$LOG_FILE" ] && rm "$LOG_FILE" && echo "  Removed: $LOG_FILE"

echo ""
echo "  ✅ Uninstall complete. Remember to also remove the Chrome extension."
echo ""
