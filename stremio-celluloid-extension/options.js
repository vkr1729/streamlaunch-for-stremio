// options.js — StreamLaunch for Stremio
// Saves and loads the user's preferred media player to/from chrome.storage.local
//
// Fixes:
//   P3-6: Check chrome.runtime.lastError after storage.set; show error state.
//   L6  : Validate saved value against known player set before use in selector.

const DEFAULT_PLAYER = 'mpv';
const VALID_PLAYERS  = ['mpv', 'vlc', 'haruna', 'celluloid'];

// Load saved preference and pre-select the correct radio button
chrome.storage.local.get(['playerChoice'], function (result) {
  const saved = result.playerChoice;

  // L6: Validate the stored value before using it in querySelector
  const effective = VALID_PLAYERS.includes(saved) ? saved : DEFAULT_PLAYER;

  // Match by iterating radio inputs (avoids CSS selector injection risk)
  const radios = document.querySelectorAll('input[name="player"]');
  for (const radio of radios) {
    if (radio.value === effective) {
      radio.checked = true;
      break;
    }
  }
});

// Save on button click
document.getElementById('saveBtn').addEventListener('click', function () {
  const selected = document.querySelector('input[name="player"]:checked');
  const msg      = document.getElementById('statusMsg');

  if (!selected) {
    msg.textContent = '⚠ Please select a player first.';
    msg.className   = 'status-msg visible error';
    setTimeout(() => {
      msg.classList.remove('visible');
      msg.textContent = '';
    }, 3000);
    return;
  }

  const choice = selected.value;

  // L6: Extra guard — only save known-valid values
  if (!VALID_PLAYERS.includes(choice)) {
    console.error('StreamLaunch options: unexpected player value', choice);
    return;
  }

  chrome.storage.local.set({ playerChoice: choice }, function () {
    // P3-6: Check for storage errors
    if (chrome.runtime.lastError) {
      msg.textContent = '✕ Save failed: ' + chrome.runtime.lastError.message;
      msg.className   = 'status-msg visible error';
      setTimeout(() => {
        msg.classList.remove('visible');
        msg.textContent = '';
      }, 4000);
      return;
    }
    msg.textContent = '✓ Saved!';
    msg.className   = 'status-msg visible';
    setTimeout(() => {
      msg.classList.remove('visible');
      msg.textContent = '';
    }, 2500);
  });
});
