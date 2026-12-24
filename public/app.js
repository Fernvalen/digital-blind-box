// Extract ?u= access token from URL parameters on page load
const urlParams = new URLSearchParams(window.location.search);
const userAccessToken = urlParams.get('u');

// DOM Elements
const codeInput = document.getElementById('code-input');
const claimBtn = document.getElementById('claim-btn');
const statusDiv = document.getElementById('status');
const videoPlayer = document.getElementById('reveal-video');
const revealImage = document.getElementById('reveal-image');
const placeholder = document.getElementById('placeholder');
const resultCard = document.getElementById('result-card');
const itemName = document.getElementById('item-name');
const itemRarity = document.getElementById('item-rarity');

// Event Listeners
claimBtn.addEventListener('click', handleClaim);
codeInput.addEventListener('input', handleCodeInput);
codeInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !claimBtn.disabled) {
    handleClaim();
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
      placeholder.style.display = 'block';
    };
    revealImage.src = item.poster;
    revealImage.alt = item.name || 'Revealed figurine';
    revealImage.style.display = 'block';
  } else {
    revealImage.style.display = 'none';
    placeholder.style.display = 'block';
  }
}

async function handleClaim() {
  const code = formatClaimCode(codeInput.value, { trailingDash: false });
  codeInput.value = code;

  if (!code) {
    setStatus('Please enter a claim code.', 'error');
    return;
  }

  // Lock UI and reset any previous reveal state
  claimBtn.disabled = true;
  resultCard.style.display = 'none';
  videoPlayer.style.display = 'none';
  revealImage.style.display = 'none';
  placeholder.style.display = 'block';
  setStatus('Unboxing your reward...', '');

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
      return;
    }

    if (!data?.item) {
      setStatus('Unexpected server response. Please try again.', 'error');
      return;
    }

    // Display reveal details
    setStatus('Unboxed successfully!', 'success');

    // Hide box emoji placeholder and activate video (with silent image fallback)
    placeholder.style.display = 'none';
    if (data.item.media) {
      videoPlayer.style.display = 'block';
      videoPlayer.poster = data.item.poster || '';
      videoPlayer.onerror = () => {
        reportClientError({
          type: 'media_load_error',
          itemId: data.item.id,
          media: data.item.media,
          code
        });
        showImageFallback(data.item);
      };
      videoPlayer.src = data.item.media;
      videoPlayer.load();
      videoPlayer.play().catch(() => {
        // Autoplay may be blocked by browser policy; poster remains visible
      });
    } else {
      reportClientError({
        type: 'media_missing',
        itemId: data.item.id,
        code
      });
      showImageFallback(data.item);
    }

    // Update metadata card
    itemName.textContent = data.item.name;
    itemRarity.textContent = data.item.rarity;
    itemRarity.className = `rarity-tag rarity-${data.item.rarity.toLowerCase()}`;
    resultCard.style.display = 'block';
  } catch {
    setStatus('Something went wrong while processing the response. Please try again.', 'error');
  } finally {
    claimBtn.disabled = false;
  }
}

function setStatus(msg, type) {
  statusDiv.textContent = msg;
  statusDiv.className = `status-msg ${type ? 'status-' + type : ''}`;
}