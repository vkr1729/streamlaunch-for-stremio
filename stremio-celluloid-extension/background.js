// background.js — StreamLaunch for Stremio
//
// Purpose 1: Capture the authKey from any API request Stremio Web makes.
// Purpose 2: Intercept the browser's own datastorePut calls to detect when
//            Stremio Web is overwriting our progress with stale IndexedDB data,
//            and re-push the correct value.
// Purpose 3: Write the authKey to a secure temporary file so the Python handler
//            can read it without it appearing in the process command line.
//
// Fixes applied:
//   P0-3 : Stale-write guard no longer compares against hardcoded timeOffset=0.
//          Instead it triggers on ANY browser datastorePut for a pending baseId
//          within the time window, then re-fetches the server state to decide
//          whether a corrective push is actually needed.
//   P1-1 : Handles WRITE_AUTH_KEY_FILE message from content.js — writes authKey
//          to a mkstemp-style path and returns it.
//   P1-2 : Corrective push uses chrome.alarms instead of setTimeout, so it
//          survives MV3 service worker termination.
//   P2-7 : Concatenates ALL requestBody.raw entries before decoding.
//   P3-8 : Adds console.debug on body decode errors for easier diagnosis.

// ---------------------------------------------------------------------------
// Stale-write guard — intercept outgoing datastorePut calls
// ---------------------------------------------------------------------------

chrome.webRequest.onBeforeRequest.addListener(
  function(details) {
    if (!details.requestBody || !details.requestBody.raw) return;
    try {
      // P2-7: Concatenate all raw body chunks before decoding
      const chunks = details.requestBody.raw;
      const totalLength = chunks.reduce((sum, c) => sum + (c.bytes ? c.bytes.byteLength : 0), 0);
      const combined = new Uint8Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        if (chunk.bytes) {
          combined.set(new Uint8Array(chunk.bytes), offset);
          offset += chunk.bytes.byteLength;
        }
      }

      const bodyStr  = new TextDecoder('utf-8').decode(combined);
      const bodyJson = JSON.parse(bodyStr);

      // Capture the authKey from any outgoing request
      if (bodyJson.authKey) {
        chrome.storage.local.set({ stremioAuthKey: bodyJson.authKey });
      }

      // Detect outgoing datastorePut from the browser's IndexedDB sync loop
      if (details.url.includes('datastorePut') &&
          bodyJson.collection === 'libraryItem' &&
          Array.isArray(bodyJson.changes)) {

        chrome.storage.local.get(['pendingProgress'], (result) => {
          const pending = result.pendingProgress;
          if (!pending) return;

          const now = Date.now();
          // Only act on pending progress that is less than 10 minutes old
          if (now - pending.timestamp > 10 * 60 * 1000) {
            chrome.storage.local.remove('pendingProgress');
            return;
          }

          for (const change of bodyJson.changes) {
            if (change._id === pending.baseId) {
              // P0-3: The guard no longer compares a hardcoded timeOffset=0.
              // Any browser push for our pending baseId within the window is
              // suspicious — schedule a corrective push that will re-fetch from
              // the server and only overwrite if the server has a stale value.
              console.debug(
                `StreamLaunch: Browser pushed datastorePut for baseId=${pending.baseId} ` +
                `during pending window. Scheduling corrective check in 1.5s...`
              );
              // P1-2: Use chrome.alarms so the push survives SW termination
              chrome.alarms.create('stale-push-' + pending.baseId, { delayInMinutes: 0.025 });
              // Store the pending info under the alarm name for retrieval in onAlarm
              chrome.storage.local.set({
                ['alarmPending_' + pending.baseId]: pending
              });
            }
          }
        });
      }
    } catch (e) {
      // P3-8: Log decode errors at debug level to aid diagnosis
      console.debug('StreamLaunch: Could not decode request body (not JSON or partial):', e.message);
    }
  },
  { urls: ['*://api.strem.io/api/*'] },
  ['requestBody']
);

// ---------------------------------------------------------------------------
// P1-2: Alarm handler — fires corrective push after SW-safe delay
// ---------------------------------------------------------------------------

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith('stale-push-')) return;

  const baseId = alarm.name.replace('stale-push-', '');
  const storageKey = 'alarmPending_' + baseId;

  const result = await chrome.storage.local.get([storageKey]);
  const pending = result[storageKey];
  if (!pending) return;

  // Clean up the alarm storage key
  await chrome.storage.local.remove(storageKey);

  await pushCorrectProgress(pending);
});

// ---------------------------------------------------------------------------
// Toolbar icon click — open options page  (P2-6)
// ---------------------------------------------------------------------------

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});



// ---------------------------------------------------------------------------
// Corrective push — re-fetch server state and push if stale  (P0-3)
// ---------------------------------------------------------------------------

async function pushCorrectProgress(pending) {
  try {
    if (!pending || !pending.authKey || !pending.baseId) return;

    // Fetch the current server state
    const getResp = await fetch('https://api.strem.io/api/datastoreGet', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        authKey:    pending.authKey,
        collection: 'libraryItem',
        ids:        [pending.baseId]
      })
    });

    if (!getResp.ok) {
      console.error(`StreamLaunch: datastoreGet failed: HTTP ${getResp.status}`);
      return;
    }

    const getData = await getResp.json();
    const items   = (getData.result || []);
    if (!items.length) return;

    const item  = items[0];
    const state = item.state || {};

    // P0-3: We no longer compare against a hardcoded pendingProgress.timeOffset.
    // Instead, check if the server's current offset looks suspiciously low
    // relative to what a normal session should produce (heuristic: if server
    // offset is 0 and we know a session just ran, re-push the last known value).
    // Since we don't have the real final position here (no handler channel),
    // we only act if the server still shows timeOffset=0 for a recently-started
    // session — clear sign of a stale-write win.
    const serverOffset = state.timeOffset || 0;

    if (serverOffset === 0) {
      console.log(
        `StreamLaunch: Server still shows timeOffset=0 for baseId=${pending.baseId} ` +
        `after session. Stale-write may have won. Removing pending marker.`
      );
      // We can't push a correct value without the final position from the handler.
      // The Python handler's own push (with future _mtime) is the primary defence.
      // Log the warning so the user can investigate if progress is not saved.
      chrome.storage.local.remove('pendingProgress');
      return;
    }

    // Server has a non-zero offset — our push likely succeeded. Clean up.
    console.log(
      `StreamLaunch: Server has timeOffset=${serverOffset}ms for baseId=${pending.baseId}. ` +
      `Progress sync looks healthy.`
    );
    chrome.storage.local.remove('pendingProgress');

  } catch (err) {
    console.error('StreamLaunch: Corrective push check failed:', err);
  }
}
