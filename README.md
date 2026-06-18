<p align="center">
  <img src="assets/logo.png" alt="StreamLaunch for Stremio" width="120px">
</p>

# StreamLaunch for Stremio

<p align="center">
  <strong>Watch Stremio Web content in your favourite Linux media player — with automatic progress sync.</strong>
</p>

<p align="center">
  A Chrome extension + lightweight Python handler that intercepts playback on
  <a href="https://web.stremio.com">web.stremio.com</a> and launches it in
  <strong>mpv</strong>, <strong>VLC</strong>, <strong>Haruna</strong>, or <strong>Celluloid</strong>
  instead of the browser's built-in player.
  Your watch position is saved back to your Stremio account automatically when you close the player.
</p>

---

## Features

- 🎬 **Supports mpv, VLC, Haruna, and Celluloid** — choose your player in the extension options
- ▶️ **Seamless resume** — fetches your watch progress and seeks to the right position on launch
- 🔄 **Automatic progress sync** — pushes your final position back to Stremio when the player closes
- 🛡️ **Stale-write protection** — actively guards against Stremio's own browser sync loop overwriting your progress
- ⚙️ **Zero config** — one install script sets everything up; no terminal knowledge needed after that

---

## Requirements

- Linux (x86_64) with a systemd session (D-Bus)
- Python 3.6+
- `busctl` (part of `systemd-utils`, pre-installed on almost all modern distros)
- At least one of: `mpv` (requires `mpv-mpris` plugin), `vlc`, `haruna`, `celluloid`
- Google Chrome or Chromium

---

## Installation

### Step 1 — Run the install script

```bash
git clone https://github.com/kedarnath-reddy-vallaboina/streamlaunch-for-stremio.git
cd streamlaunch-for-stremio
chmod +x install.sh
./install.sh
```

This will:
- Copy `stremio-player-handler` to `~/.local/bin/`
- Create a `.desktop` entry that registers the `stremio-player://` custom protocol
- Register the protocol with `xdg-mime`

### Step 2 — Load the Chrome extension

1. Open Chrome and go to `chrome://extensions`
2. Enable **Developer Mode** (toggle in the top-right corner)
3. Click **Load unpacked** and select the `stremio-celluloid-extension/` folder

### Step 3 — Choose your player

Click the extension icon in the Chrome toolbar to open the **Options** page → select your preferred player → **Save**.

### Step 4 — Watch

Open [web.stremio.com](https://web.stremio.com), log in, and click **Play** on any title.
The extension intercepts the playback and launches it in your chosen player automatically.

---

## 📸 Visual Preview

### Extension Options Page

Choose your preferred media player from a clean, dark-themed options page:

<p align="center">
  <img src="assets/options-screenshot.png" alt="StreamLaunch options page showing player selection" width="400px">
</p>

---

## Uninstall

```bash
./uninstall.sh
```

Then remove the extension from `chrome://extensions`.

---

## How It Works

This section explains the technical approach in full — both for users who want to
understand what they're installing, and for Google Web Store reviewers assessing
the extension's permissions.

### Architecture Overview

```mermaid
graph TD
    A[User clicks Play on web.stremio.com] --> B[content.js detects the player URL hash]
    B --> C[Reads playerChoice from chrome.storage]
    C --> D[Redirects browser to stremio-player:// URI]

    D --> E[Linux OS intercepts the custom protocol]
    E --> F[xdg-open looks up .desktop file]
    F --> G[Launches stremio-player-handler as subprocess]

    G --> H[Decode Payload: URL-decode → base64 → zlib → JSON]
    H --> I[Fetch watch progress from api.strem.io/datastoreGet]
    I --> J[Launch chosen player with seek position flag]

    J --> K[mpv / VLC / Haruna / Celluloid opens the stream]
    K --> L[Handler finds player on D-Bus via busctl]
    L --> M[Poll MPRIS Position every 1 second]
    M --> N{Player still running?}
    N -- Yes --> M
    N -- No --> O[Push final position to api.strem.io/datastorePut]
    O --> P[Set _mtime = now + 2s to win conflict race]
    P --> Q[Verify write landed after 3 seconds]

    B --> R[background.js captures authKey from outgoing API calls]
    R --> S[Stores authKey in chrome.storage.local]
    S --> T{Browser sync pushes stale timeOffset?}
    T -- Yes --> U[Schedule corrective datastorePut after 1.5s]
    T -- No --> V[No action needed]
```

### Key Technical Decisions Explained

#### 1. Custom URI Scheme (`stremio-player://`)

When `content.js` detects the Stremio player route (`#/player/...`), it cannot
directly launch a desktop application — browsers intentionally prevent this for
security. The standard solution is a **custom URI scheme**: the browser
redirects to `stremio-player://...`, the OS intercepts it via the `.desktop` file,
and the OS launches the Python handler as a normal subprocess.

#### 2. Why `webRequest` with `requestBody`

The extension needs your Stremio `authKey` to:
- Fetch your existing watch progress before launching the player
- Push your updated progress back to Stremio when the player closes

The cleanest way to obtain this token silently (without asking the user to
copy-paste it) is to read it from the outgoing API requests that Stremio Web
already makes to `api.strem.io`. The `webRequest` permission with `requestBody`
access is the only Chrome API that allows reading request bodies.

**The `authKey` never leaves your machine** — it is stored only in
`chrome.storage.local` and is only sent to `api.strem.io`, the same server it
came from.

#### 3. MPRIS / D-Bus for Playback Tracking

All four supported players publish their playback state on the Linux **D-Bus
session bus** via the [MPRIS2 interface](https://specifications.freedesktop.org/mpris-spec/latest/).
This is the standard Linux IPC mechanism for media players — no player-specific
plugins or APIs are needed. The handler polls the `Position` property every
second via `busctl`, giving 1-second resolution on the final saved position.

#### 4. The `_mtime` Future-Timestamp Trick

This is the most non-obvious part of the design.

**The problem:** Stremio Web (and the Stremio desktop app) cache your library
state in IndexedDB and periodically push it to `api.strem.io`. If a Stremio
client syncs *after* our handler pushes the final watch position, it overwrites
our update with its stale cached value. The server resolves conflicts by
comparing `_mtime` timestamps — the newer `_mtime` wins.

**The solution:** When we push our update, we set `_mtime` to 2 seconds in the
future. This means our write always has the newest timestamp, so even if a
Stremio client syncs milliseconds after us, our update survives.

**Verification:** After pushing, the handler waits 3 seconds and re-reads the
server state to confirm the write actually landed and wasn't overwritten.

#### 5. Stale-Write Guard in `background.js`

As a second line of defence, `background.js` monitors every outgoing
`datastorePut` call from Stremio Web. If it detects that the browser is about
to push a `timeOffset` that is *older* than our saved progress, it schedules a
corrective push 1.5 seconds later to restore the correct value. This covers the
edge case where the Stremio tab is still open when the player closes.

---

## Supported Players — Command Reference

| Player    | Launch command                          | Seek flag         | MPRIS bus name                                              |
|-----------|-----------------------------------------|-------------------|-------------------------------------------------------------|
| mpv       | `mpv --player-operation-mode=pseudo-gui`| `--start=N`       | `org.mpris.MediaPlayer2.mpv`                                |
| VLC       | `vlc`                                   | `--start-time=N`  | `org.mpris.MediaPlayer2.vlc`                                |
| Haruna    | `haruna`                                | `--mpv-start=N`   | `org.mpris.MediaPlayer2.haruna`                             |
| Celluloid | `celluloid --new-window`                | `--mpv-start=N`   | `org.mpris.MediaPlayer2.io.github.celluloid_player.Celluloid` |

---

## Debugging

The handler writes a debug log to `~/.local/share/stremio-player-handler/handler.log`.

```bash
tail -f ~/.local/share/stremio-player-handler/handler.log
```

Common issues:

| Symptom | Likely cause | Fix |
|---|---|---|
| Nothing happens when clicking Play | Protocol not registered | Re-run `install.sh` |
| Player opens but starts from beginning | No authKey captured yet | Reload the Stremio tab and try again |
| Progress not saving | Player closed before MPRIS was detected | Wait a few seconds after the player opens before closing it |
| `busctl: command not found` | Non-systemd distro | Install `systemd-utils` or use a systemd-based distro |

---

## Chrome Web Store Permissions Justification

This extension requests the following permissions:

| Permission | Why it's needed |
|---|---|
| `webRequest` + `requestBody` | To silently read the `authKey` from Stremio's own API calls — without asking the user to copy-paste their token manually |
| `storage` | To persist the `authKey` and player preference locally |
| `*://api.strem.io/*` | To fetch and push watch progress |
| `*://web.stremio.com/*` | To run the content script on the Stremio Web player page |

---

## Contributing

Pull requests welcome! Areas of interest:
- macOS support (via AppleScript / `lsof` instead of D-Bus)
- Windows support (via Named Pipes)
- Additional players (IINA, Kodi, etc.)

---

## License

MIT — see [LICENSE](LICENSE)

---

## Privacy Policy

See [PRIVACY.md](PRIVACY.md)
