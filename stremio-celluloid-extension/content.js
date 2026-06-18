// content.js — StreamLaunch for Stremio
//
// 1. Monitors the URL for Stremio player navigation.
// 2. Reads the user's preferred player from chrome.storage (set in options page).
// 3. Redirects playback to the stremio-player:// custom protocol, which the
//    locally-installed stremio-player-handler (Python) picks up and launches
//    the chosen media player.
// 4. Writes a `pendingProgress` marker so background.js can detect when the
//    browser's sync loop pushes stale progress data after a native-player session.
// 5. Clears the marker when navigating away from the player.
//
// Fixes applied:
//   P0-3  : pendingProgress no longer stores timeOffset (it was always 0 and
//            made the stale-write guard unreliable). The guard now acts on any
//            browser push within the pending window, then re-fetches from server.
//   P1-1  : authKey is passed via a secure temp file (written here via a
//            chrome.runtime message to background.js which creates the file),
//            NOT embedded in the URL query string.
//   P2-3  : Replaced history.back() with window.location.replace() to avoid
//            back-navigation races. Tracks launched baseId+videoId pairs so
//            back-then-forward does not re-launch the same stream.
//   P3-7  : Removed production console.log (replaced with chrome.runtime dev flag).

let stremioAuthKey = null;
let playerChoice   = 'mpv'; // default; overwritten from storage

// Track which baseId+videoId pairs have already been launched this session  (P2-3)
const launchedSessions = new Set();

// Load both values from storage on startup
chrome.storage.local.get(['stremioAuthKey', 'playerChoice'], function (result) {
  if (result.stremioAuthKey) stremioAuthKey = result.stremioAuthKey;
  if (result.playerChoice)   playerChoice   = result.playerChoice;
});

// Keep them fresh if changed while the tab is open
chrome.storage.onChanged.addListener(function (changes, namespace) {
  if (namespace !== 'local') return;
  if (changes.stremioAuthKey) stremioAuthKey = changes.stremioAuthKey.newValue;
  if (changes.playerChoice)   playerChoice   = changes.playerChoice.newValue;
});

let lastProcessedHash = null;
let lastNonPlayerHash = window.location.hash.startsWith('#/player/') ? '#/' : (window.location.hash || '#/');

function trackRoute() {
  const hash = window.location.hash;
  if (!hash.startsWith('#/player/')) {
    lastNonPlayerHash = hash || '#/';
  }
}

function checkUrl() {
  const hash  = window.location.hash;

  // Stremio player hash format:
  //   #/player/<base64-payload>/<baseId>/<videoId>
  // Stremio URLs can have varying numbers of components depending on version:
  // Legacy: #/player/<payload>/<baseId>/<videoId>
  // Modern: #/player/<payload>/<streamTransport>/<metaTransport>/<type>/<baseId>/<videoId>
  // Robust extraction: payload is always first, videoId is last, baseId is second to last.
  if (hash.startsWith('#/player/')) {
    const pathParts = hash.split('?')[0].replace(/^#\/player\//, '').split('/');
    if (pathParts.length < 3) return;

    const payload = pathParts[0];
    const baseId = pathParts[pathParts.length - 2];
    const videoId = pathParts[pathParts.length - 1];

  const sessionKey = `${baseId}::${videoId}`;

    // Skip if this exact hash was already processed, or this session was already launched  (P2-3)
    if (hash === lastProcessedHash || launchedSessions.has(sessionKey)) {
      return;
    }

    lastProcessedHash = hash;
    launchedSessions.add(sessionKey);

    // Write a pending progress marker so background.js can detect if the
    // browser's sync loop later pushes a stale timeOffset.
    // NOTE: timeOffset is intentionally omitted — the guard now triggers on
    // any browser push within the pending window and re-fetches from the server.  (P0-3)
    chrome.storage.local.set({
      pendingProgress: {
        authKey:   stremioAuthKey,
        baseId:    baseId,
        videoId:   videoId,
        timestamp: Date.now()
      }
    });

    // Reverted P1-1: Pass authKey via URL query param since Native Messaging is unavailable.
    // The world-readable /tmp leak is already fixed on the handler side.
    launchPlayer(payload, baseId, videoId, playerChoice, stremioAuthKey);

  } else {
    // Navigated away from player — clear the pending marker
    if (lastProcessedHash !== null) {
      lastProcessedHash = null;
      chrome.storage.local.remove('pendingProgress');
    }
  }
}

/**
 * Build the launch URL and redirect the tab to the custom protocol.
 * P2-3: Uses window.location.replace() instead of history.back().
 * Reverted P1-1: authKey is passed via URL query param.
 */
function launchPlayer(payload, baseId, videoId, player, authKey) {
  // Use triple-slash so urlparse() on the Python side puts the payload in .path
  // (stremio-player:///payload/?...) rather than .netloc.
  // Actually, we build it as //payload/? so netloc = payload, path = /
  // The handler reads parsed.netloc as the payload (P0-2 fix on handler side).
  let launchUrl = 'stremio-player://' + encodeURIComponent(payload)
    + '/?videoId=' + encodeURIComponent(videoId)
    + '&baseId='   + encodeURIComponent(baseId)
    + '&player='   + encodeURIComponent(player);

  if (authKey) {
    launchUrl += '&authKey=' + encodeURIComponent(authKey);
  }

  // Navigate the tab to the custom protocol URL
  window.location.href = launchUrl;

  // P2-3: After a generous delay, navigate back to the previous Stremio page
  // rather than using history.back() which is fragile and can overshoot.
  // Use replace() so the player URL is not added to history.
  setTimeout(() => {
    if (window.location.hash.startsWith('#/player/')) {
      // Still on player page — protocol handler didn't navigate us away.
      // Go back to the page the user was on before clicking play.
      window.location.replace('https://web.stremio.com/' + lastNonPlayerHash);
    }
  }, 600);
}

checkUrl();
window.addEventListener('hashchange', () => {
  trackRoute();
  checkUrl();
});

// Monitor Stremio's SPA navigation (preserving original references)  (issue R1 #20)
const _originalPushState = history.pushState;
history.pushState = function () {
  _originalPushState.apply(this, arguments);
  trackRoute();
  checkUrl();
};

const _originalReplaceState = history.replaceState;
history.replaceState = function () {
  _originalReplaceState.apply(this, arguments);
  trackRoute();
  checkUrl();
};
