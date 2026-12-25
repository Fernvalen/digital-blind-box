// Extract ?u= access token from URL parameters on page load
const urlParams = new URLSearchParams(window.location.search);
const userAccessToken = urlParams.get('u');

// DOM Elements
const claimForm = document.getElementById('claim-form');
const codeInput = document.getElementById('code-input');
const claimBtn = document.getElementById('claim-btn');
const statusDiv = document.getElementById('status-msg');
const suspenseStage = document.getElementById('suspense-stage');
const boxElement = document.getElementById('box-element');
const tapHint = document.getElementById('tap-hint');
const revealArea = document.getElementById('reveal-area');
const mediaWrapper = document.getElementById('media-wrapper');
const videoPlayer = document.getElementById('reveal-video');
const revealImage = document.getElementById('reveal-image');
const itemName = document.getElementById('item-name');
const itemRarity = document.getElementById('item-rarity');
const resetBtn = document.getElementById('reset-btn');
const ratesModal = document.getElementById('rates-modal');
const ratesOpenBtn = document.getElementById('rates-open-btn');
const ratesCloseBtn = document.getElementById('rates-close-btn');

// Unboxing State
let pendingItemData = null;
let pendingClaimCode = '';
let isUnboxing = false;

// Event Listeners
claimBtn.addEventListener('click', startClaimProcess);
resetBtn.addEventListener('click', resetForm);
suspenseStage.addEventListener('click', openBox);
suspenseStage.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    openBox();
  }
});

ratesOpenBtn.addEventListener('click', () => toggleRatesModal(true));
ratesCloseBtn.addEventListener('click', () => toggleRatesModal(false));
ratesModal.addEventListener('click', (event) => {
  if (event.target === ratesModal) {
    toggleRatesModal(false);
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !ratesModal.classList.contains('hidden')) {
    toggleRatesModal(false);
  }
});

codeInput.addEventListener('input', handleCodeInput);
codeInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !claimBtn.disabled) {
    startClaimProcess();
    return;
  }

  // Allow Backspace right after a dash to delete the preceding character + dash smoothly
  if (
    event.key === 'Backspace' &&
    codeInput.selectionStart === codeInput.selectionEnd &&
    codeInput.selectionStart > 0 &&
    codeInput.value[codeInput.selectionStart - 1] === '-'
  ) {
    event.preventDefault();
    const pos = codeInput.selectionStart;
    const rawBefore = codeInput.value.slice(0, pos - 1);
    const rawAfter = codeInput.value.slice(pos);
    const updated = rawBefore.slice(0, -1) + rawAfter;
    const cleanCountBefore = rawBefore.slice(0, -1).replace(/[^a-zA-Z0-9]/g, '').length;
    applyFormattedCode(updated, cleanCountBefore);
  }
});

function formatClaimCode(value, { trailingDash = true } = {}) {
  const clean = value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 10);
  if (clean.length < 3) return clean;
  if (clean.length === 3) return trailingDash ? `${clean}-` : clean;
  if (clean.length < 7) return `${clean.slice(0, 3)}-${clean.slice(3)}`;
  if (clean.length === 7) {
    const base = `${clean.slice(0, 3)}-${clean.slice(3)}`;
    return trailingDash ? `${base}-` : base;
  }
  return `${clean.slice(0, 3)}-${clean.slice(3, 7)}-${clean.slice(7)}`;
}

function applyFormattedCode(rawValue, cleanCharsBeforeCursor) {
  const formatted = formatClaimCode(rawValue, { trailingDash: true });
  codeInput.value = formatted;

  // Restore cursor position based on alphanumeric character count, placing cursor after auto-inserted dash
  let seen = 0;
  let nextPos = formatted.length;
  for (let i = 0; i < formatted.length; i++) {
    if (seen >= cleanCharsBeforeCursor) {
      nextPos = i;
      break;
    }
    if (formatted[i] !== '-') seen++;
  }
  if (formatted[nextPos] === '-') {
    nextPos++;
  }
  codeInput.setSelectionRange(nextPos, nextPos);
}

function handleCodeInput() {
  const cursorPos = codeInput.selectionStart ?? codeInput.value.length;
  const cleanCharsBeforeCursor = codeInput.value
    .slice(0, cursorPos)
    .replace(/[^a-zA-Z0-9]/g, '').length;
  applyFormattedCode(codeInput.value, cleanCharsBeforeCursor);
}

function reportClientError(payload) {
  console.warn('Client media error:', payload);
  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      if (navigator.sendBeacon('/api/client-error', blob)) return;
    }
    fetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true
    }).catch(() => {});
  } catch {
    // Ignore background telemetry errors
  }
}

function showImageFallback(item) {
  videoPlayer.style.display = 'none';
  videoPlayer.removeAttribute('src');

  if (item.poster) {
    revealImage.onerror = () => {
      revealImage.style.display = 'none';
    };
    revealImage.src = item.poster;
    revealImage.alt = item.name || 'Revealed figurine';
    revealImage.style.display = 'block';
  } else {
    revealImage.style.display = 'none';
  }
}

async function startClaimProcess() {
  const code = formatClaimCode(codeInput.value, { trailingDash: false });
  codeInput.value = code;
  setStatus('', '');

  if (!code) {
    setStatus('Please enter a claim code.', 'error');
    return;
  }

  claimBtn.disabled = true;
  claimBtn.textContent = 'Validating...';

  // Construct API endpoint URL with optional access_token query param
  let apiEndpoint = '/api/pull';
  if (userAccessToken) {
    apiEndpoint += `?u=${encodeURIComponent(userAccessToken)}`;
  }

  let response;
  try {
    response = await fetch(apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code })
    });
  } catch {
    setStatus('Unable to reach the server. Please check your connection and try again.', 'error');
    claimBtn.disabled = false;
    claimBtn.textContent = 'Claim & Open';
    return;
  }

  try {
    const rawText = await response.text();
    let data = {};
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = {};
      }
    }

    if (!response.ok) {
      const fallbackMessage =
        response.status === 404 ? 'Invalid claim code.' :
        response.status >= 500 ? 'Server error. Please try again later.' :
        'Failed to claim code.';
      setStatus(data.error || fallbackMessage, 'error');
      claimBtn.disabled = false;
      claimBtn.textContent = 'Claim & Open';
      return;
    }

    if (!data?.item) {
      setStatus('Unexpected server response. Please try again.', 'error');
      claimBtn.disabled = false;
      claimBtn.textContent = 'Claim & Open';
      return;
    }

    // 1. Store item payload for reveal phase
    pendingItemData = data.item;
    pendingClaimCode = code;

    // 2. Preload video buffer in background while user taps the box
    if (pendingItemData.poster) {
      videoPlayer.poster = pendingItemData.poster;
    } else {
      videoPlayer.removeAttribute('poster');
    }
    if (pendingItemData.media) {
      videoPlayer.src = pendingItemData.media;
      videoPlayer.load();
    }

    // 3. Swap form to sealed mystery box
    claimForm.classList.add('hidden');
    suspenseStage.classList.remove('hidden');
  } catch {
    setStatus('Something went wrong while processing the response. Please try again.', 'error');
    claimBtn.disabled = false;
    claimBtn.textContent = 'Claim & Open';
  }
}

function openBox() {
  if (isUnboxing || !pendingItemData) return;
  isUnboxing = true;

  // Trigger suspense shake
  tapHint.textContent = 'Unboxing...';
  boxElement.classList.add('shake');

  // Burst box open after shake duration
  setTimeout(() => {
    boxElement.classList.remove('shake');
    boxElement.classList.add('burst-open');

    setTimeout(() => {
      suspenseStage.classList.add('hidden');
      renderRevealScreen(pendingItemData);
    }, 450);
  }, 1100);
}

function renderRevealScreen(item) {
  itemName.textContent = item.name;

  const rarity = (item.rarity || 'common').toLowerCase();
  itemRarity.textContent = item.rarity;
  itemRarity.className = `rarity-tag ${rarity}`;
  mediaWrapper.className = 'media-container';

  // Play preloaded video with silent image fallback
  revealImage.style.display = 'none';
  if (item.media) {
    videoPlayer.style.display = 'block';
    videoPlayer.poster = item.poster || '';
    videoPlayer.onerror = () => {
      reportClientError({
        type: 'media_load_error',
        itemId: item.id,
        media: item.media,
        code: pendingClaimCode
      });
      showImageFallback(item);
    };
    const playPromise = videoPlayer.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Autoplay may be blocked by browser policy; poster remains visible
      });
    }
  } else {
    reportClientError({
      type: 'media_missing',
      itemId: item.id,
      code: pendingClaimCode
    });
    showImageFallback(item);
  }

  // Trigger tier-matched celebrations & container glows
  const hasConfetti = typeof confetti === 'function';
  if (rarity === 'rare') {
    mediaWrapper.classList.add('glow-rare');
    if (hasConfetti) {
      confetti({
        particleCount: 50,
        spread: 65,
        origin: { y: 0.65 }
      });
    }
  } else if (rarity === 'secret' || rarity === 'chase') {
    mediaWrapper.classList.add('glow-secret');
    if (hasConfetti) {
      confetti({
        particleCount: 120,
        spread: 100,
        origin: { y: 0.6 },
        colors: ['#fbbf24', '#ec4899', '#8b5cf6', '#ffffff']
      });
    }
  } else if (hasConfetti) {
    confetti({
      particleCount: 20,
      spread: 40,
      origin: { y: 0.7 }
    });
  }

  revealArea.classList.remove('hidden');
}

function resetForm() {
  isUnboxing = false;
  pendingItemData = null;
  pendingClaimCode = '';

  boxElement.className = 'blind-box';
  tapHint.textContent = 'Tap to open your box!';

  claimBtn.disabled = false;
  claimBtn.textContent = 'Claim & Open';

  videoPlayer.pause();
  videoPlayer.onerror = null;
  videoPlayer.style.display = 'none';
  videoPlayer.removeAttribute('src');
  videoPlayer.removeAttribute('poster');
  videoPlayer.load();

  revealImage.style.display = 'none';
  revealImage.removeAttribute('src');

  codeInput.value = '';
  setStatus('', '');
  revealArea.classList.add('hidden');
  claimForm.classList.remove('hidden');
  codeInput.focus();
}

function toggleRatesModal(show) {
  if (show) {
    ratesModal.classList.remove('hidden');
  } else {
    ratesModal.classList.add('hidden');
  }
}

function setStatus(msg, type) {
  statusDiv.textContent = msg;
  statusDiv.className = `status-msg ${type ? 'status-' + type : ''}`;
}
