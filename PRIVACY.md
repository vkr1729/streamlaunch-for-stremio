# Privacy Policy — StreamLaunch for Stremio

**Last updated: June 2026**

## Overview

StreamLaunch for Stremio ("the Extension") is a free, open-source Chrome extension
that redirects video playback from Stremio Web to a locally-installed media player
(mpv, VLC, Haruna, or Celluloid). This privacy policy explains what data the
Extension reads, why, and what it does with it.

---

## What data does the Extension access?

### 1. Stremio Authentication Token (`authKey`)

**What:** The Extension reads the `authKey` field from outgoing API requests that
your browser makes to `https://api.strem.io`. This is the same authentication
token that Stremio Web already uses to interact with its own API.

**Why:** The `authKey` is needed to:
- Fetch your existing watch progress for a title (so the player can resume from
  where you left off).
- Push your updated watch position back to Stremio after you finish watching
  (so your progress is saved and synced across your Stremio clients).

**Where it goes:** The `authKey` is stored only in `chrome.storage.local` — a
local, browser-sandboxed storage area on your own machine. It is **never** sent
to any third-party server. It is only sent back to `https://api.strem.io`, the
same server it originally came from.

### 2. Watch Progress (timeOffset, duration)

**What:** The Extension records your playback position while a video is open in
your chosen media player.

**Why:** To sync your watch progress back to your Stremio account, so the "Continue
Watching" feature works correctly across all your Stremio clients.

**Where it goes:** Only to `https://api.strem.io` — your own Stremio account.

### 3. Player Preference

**What:** Your preferred media player (e.g., "mpv") selected in the Extension's
options page.

**Where it goes:** Stored only in `chrome.storage.local` on your own machine.
Never transmitted anywhere.

---

## What data does the Extension NOT collect?

- No browsing history
- No personal information
- No analytics or telemetry
- No data is ever sent to any server operated by the developer of this Extension

---

## Why does the Extension need the `webRequest` permission?

The `webRequest` permission (with `requestBody` access) is required to read the
`authKey` from Stremio Web's outgoing API calls. Without it, the user would have
to manually locate and copy-paste their Stremio auth token — a poor experience.

This permission is used **only** to read the `authKey` from requests to
`https://api.strem.io`. No other request data is read or stored.

---

## Open Source

This Extension is fully open source. You can inspect every line of code at:
**https://github.com/kedarnath-reddy-vallaboina/streamlaunch-for-stremio**

---

## Contact

If you have any questions about this privacy policy, please open an issue on GitHub.
