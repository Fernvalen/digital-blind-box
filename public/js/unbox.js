import { authFetch, getCurrentFirebaseUser } from '../auth.js';
import { state, getCatalogItem, getUserAccessToken } from './state.js';
import { formatClaimCode, initCodeInput } from './code-input.js';
import { applyRarityGlow, clearMediaElements, mountCollectibleMedia } from './media.js';
import { renderVault, isVaultViewerOpen } from './vault.js';
import { renderHistory } from './history.js';

const pityPill = document.getElementById('pity-pill');
const sidebarVaultCount = document.getElementById('sidebar-vault-count');
const sidebarHistoryCount = document.getElementById('sidebar-history-count');
const sidebarProgressPct = document.getElementById('sidebar-progress-pct');
const sidebarProgressFill = document.getElementById('sidebar-progress-fill');
const panelPityFill = document.getElementById('panel-pity-fill');
const panelPityLabel = document.getElementById('panel-pity-label');
const latestPullCard = document.getElementById('latest-pull-card');

const claimForm = document.getElementById('claim-form');
const dailyFreeCard = document.getElementById('daily-free-card');
const dailyFreeBadge = document.getElementById('daily-free-badge');
const dailyFreeCopy = document.getElementById('daily-free-copy');
const dailyFreeBtn = document.getElementById('daily-free-btn');
const codeInput = document.getElementById('code-input');
const claimBtn = document.getElementById('claim-btn');
const statusDiv = document.getElementById('status-msg');
const suspenseStage = document.getElementById('suspense-stage');
const boxElement = document.getElementById('box-element');
const tapHint = document.getElementById('tap-hint');
const revealArea = document.getElementById('reveal-area');
const unlockBadge = document.getElementById('unlock-badge');
const mediaWrapper = document.getElementById('media-wrapper');
const videoPlayer = document.getElementById('reveal-video');
const revealImage = document.getElementById('reveal-image');
const scanlineOverlay = document.getElementById('scanline-overlay');
const sparkLayer = document.getElementById('spark-layer');
const itemName = document.getElementById('item-name');
const itemRarity = document.getElementById('item-rarity');
const resetBtn = document.getElementById('reset-btn');
const gotoVaultBtn = document.getElementById('goto-vault-btn');

const ratesModal = document.getElementById('rates-modal');
const ratesOpenBtn = document.getElementById('rates-open-btn');
const ratesCloseBtn = document.getElementById('rates-close-btn');

let pendingItemData = null;
let pendingPullRecord = null;
let pendingClaimCode = '';
let isUnboxing = false;
let dailyFreeCountdownTimer = null;

export function setStatus(msg, type) {
  statusDiv.textContent = msg;
  statusDiv.className = `status-msg ${type ? 'status-' + type : ''}`;
}

export function clearDailyFreeTimer() {
  if (dailyFreeCountdownTimer) {
    clearInterval(dailyFreeCountdownTimer);
    dailyFreeCountdownTimer = null;
  }
}

function toggleRatesModal(show) {
  ratesModal.classList.toggle('hidden', !show);
}

export function initUnbox({ openAuthModal, onSwitchTab }) {
  if (dailyFreeBtn) {
    dailyFreeBtn.addEventListener('click', () => handleDailyFreePullClick(openAuthModal));
  }
  claimBtn.addEventListener('click', startClaimProcess);
  resetBtn.addEventListener('click', resetForm);
  gotoVaultBtn.addEventListener('click', () => onSwitchTab('VAULT'));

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
    if (event.target === ratesModal) toggleRatesModal(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !isVaultViewerOpen() && !ratesModal.classList.contains('hidden')) {
      toggleRatesModal(false);
    }
  });

  initCodeInput(codeInput, claimBtn, startClaimProcess);
}

export function renderSummary() {
  const totalCatalog = state.catalog.length || 36;
  const uniqueOwned = new Set(state.pulls.map((p) => p.catalog_item_id)).size;
  const pct = totalCatalog > 0 ? Math.round((uniqueOwned / totalCatalog) * 100) : 0;

  sidebarVaultCount.textContent = `${uniqueOwned}/${totalCatalog}`;
  sidebarHistoryCount.textContent = String(state.pulls.length);
  sidebarProgressPct.textContent = `${pct}%`;
  sidebarProgressFill.style.width = `${pct}%`;

  const pityPct = Math.min(100, Math.round((state.pityCount / state.pityThreshold) * 100));
  pityPill.textContent = `Pity: ${state.pityCount} / ${state.pityThreshold}`;
  panelPityFill.style.width = `${pityPct}%`;
  panelPityLabel.textContent = `${state.pityCount} / ${state.pityThreshold} pulls toward guarantee`;

  const latest = state.pulls[0];
  if (!latest) {
    latestPullCard.className = 'latest-pull-empty';
    latestPullCard.textContent = 'No pulls yet in this session.';
    return;
  }

  const catalogItem = getCatalogItem(latest.catalog_item_id);
  latestPullCard.className = 'latest-pull-row';
  latestPullCard.replaceChildren();

  if (catalogItem?.poster) {
    const img = document.createElement('img');
    img.src = catalogItem.poster;
    img.alt = catalogItem.name;
    latestPullCard.appendChild(img);
  }

  const info = document.createElement('div');
  const nameEl = document.createElement('div');
  nameEl.className = 'latest-pull-name';
  nameEl.textContent = catalogItem ? catalogItem.name : latest.catalog_item_id;

  const tagEl = document.createElement('span');
  const rarity = (latest.rarity || 'common').toLowerCase();
  tagEl.className = `rarity-tag ${rarity}`;
  tagEl.textContent = rarity;

  info.appendChild(nameEl);
  info.appendChild(tagEl);
  latestPullCard.appendChild(info);
}

function formatTimeUntilReset(nextResetUtc) {
  if (!nextResetUtc) return '';
  const diffMs = Math.max(0, new Date(nextResetUtc).getTime() - Date.now());
  if (diffMs <= 0) return '';
  const totalMinutes = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
}

export function renderDailyFreeCard() {
  if (!dailyFreeCard || !dailyFreeBtn || !dailyFreeBadge || !dailyFreeCopy) return;
  clearDailyFreeTimer();

  const info = state.dailyFreePull;
  if (!info || !info.eligible) {
    dailyFreeBadge.textContent = 'Sign-In Required';
    dailyFreeCopy.textContent = state.user?.isAnonymous
      ? 'Upgrade your guest session to a registered account to unlock 1 free pull every day.'
      : 'Sign in with Google or Email to unlock 1 free blind box pull every day.';
    dailyFreeBtn.disabled = false;
    dailyFreeBtn.textContent = 'Daily Free Pull';
    dailyFreeBtn.className = 'btn-secondary daily-free-btn';
    return;
  }

  if (info.available) {
    dailyFreeBadge.textContent = 'Ready';
    dailyFreeCopy.textContent = 'Your daily free blind box is ready to open!';
    dailyFreeBtn.disabled = false;
    dailyFreeBtn.textContent = 'Claim Daily Free Pull';
    dailyFreeBtn.className = 'btn-primary daily-free-btn';
    return;
  }

  dailyFreeBadge.textContent = 'Claimed Today';
  const midnightLabel = info.timeZone && info.timeZone !== 'UTC'
    ? `${info.timeZone} midnight`
    : 'UTC midnight';
  const updateCountdownText = () => {
    const remaining = formatTimeUntilReset(info.nextResetUtc);
    if (!remaining && info.nextResetUtc && new Date(info.nextResetUtc).getTime() <= Date.now()) {
      clearDailyFreeTimer();
      state.dailyFreePull = { ...info, available: true, claimedToday: false };
      renderDailyFreeCard();
      return;
    }
    dailyFreeCopy.textContent = remaining
      ? `You already claimed today's free pull. Resets in ${remaining} (${midnightLabel}).`
      : `You already claimed today's free pull. Come back after midnight!`;
  };
  updateCountdownText();
  if (state.dailyFreePull && !state.dailyFreePull.available) {
    dailyFreeCountdownTimer = setInterval(updateCountdownText, 30000);
    dailyFreeBtn.disabled = true;
    dailyFreeBtn.textContent = 'Claimed Today';
    dailyFreeBtn.className = 'btn-secondary daily-free-btn';
  }
}

async function executePullRequest({ endpoint, body, claimCodeLabel, defaultError, onErrorReset }) {
  let response;
  try {
    response = await authFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch {
    setStatus('Unable to reach the server. Please check your connection and try again.', 'error');
    onErrorReset();
    return null;
  }

  try {
    const rawText = await response.text();
    const data = rawText ? JSON.parse(rawText) : {};

    if (!response.ok) {
      const fallbackMessage =
        response.status === 404 ? 'Invalid claim code.' :
        response.status >= 500 ? 'Server error. Please try again later.' :
        defaultError;
      setStatus(data.error || fallbackMessage, 'error');
      onErrorReset(response.status);
      return null;
    }

    if (!data?.item) {
      setStatus('Unexpected server response. Please try again.', 'error');
      onErrorReset();
      return null;
    }

    pendingItemData = data.item;
    pendingPullRecord = data.pull || null;
    pendingClaimCode = claimCodeLabel;

    mountCollectibleMedia({
      videoEl: videoPlayer,
      imageEl: revealImage,
      item: pendingItemData,
      preloadOnly: true
    });

    claimForm.classList.add('hidden');
    suspenseStage.classList.remove('hidden');
    return data;
  } catch {
    setStatus('Something went wrong while processing the response. Please try again.', 'error');
    onErrorReset();
    return null;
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

  let endpoint = '/api/pull';
  const legacyToken = getUserAccessToken();
  if (!getCurrentFirebaseUser() && legacyToken) {
    endpoint += `?u=${encodeURIComponent(legacyToken)}`;
  }

  await executePullRequest({
    endpoint,
    body: { code },
    claimCodeLabel: code,
    defaultError: 'Failed to claim code.',
    onErrorReset: () => {
      claimBtn.disabled = false;
      claimBtn.textContent = 'Claim & Open';
    }
  });
}

async function handleDailyFreePullClick(openAuthModal) {
  setStatus('', '');
  const info = state.dailyFreePull;

  if (!info || !info.eligible) {
    const isGuest = Boolean(state.user?.isAnonymous || getCurrentFirebaseUser()?.isAnonymous);
    openAuthModal({ mode: isGuest ? 'upgrade' : 'signin', enterOnComplete: false });
    return;
  }

  if (!info.available) return;

  dailyFreeBtn.disabled = true;
  dailyFreeBtn.textContent = 'Opening...';

  const data = await executePullRequest({
    endpoint: '/api/pull/daily-free',
    body: null,
    claimCodeLabel: 'DAILY_FREE',
    defaultError: 'Could not claim daily free pull.',
    onErrorReset: (status) => {
      if (status === 409 && state.dailyFreePull) {
        state.dailyFreePull = { ...state.dailyFreePull, available: false, claimedToday: true };
      }
      renderDailyFreeCard();
    }
  });

  if (data?.dailyFreePull) {
    state.dailyFreePull = data.dailyFreePull;
  }
}

function openBox() {
  if (isUnboxing || !pendingItemData) return;
  isUnboxing = true;

  tapHint.textContent = 'Unboxing...';
  boxElement.classList.add('shake');

  setTimeout(() => {
    boxElement.classList.remove('shake');
    boxElement.classList.add('burst-open');

    setTimeout(() => {
      suspenseStage.classList.add('hidden');
      renderRevealScreen(pendingItemData, pendingPullRecord);
    }, 450);
  }, 1100);
}

function spawnSparks(count) {
  sparkLayer.replaceChildren();
  for (let i = 0; i < count; i++) {
    const dot = document.createElement('span');
    dot.className = 'spark-dot';
    const angle = (Math.PI * 2 * i) / count;
    const distance = 65 + Math.random() * 75;
    dot.style.setProperty('--tx', `${Math.round(Math.cos(angle) * distance)}px`);
    dot.style.setProperty('--ty', `${Math.round(Math.sin(angle) * distance)}px`);
    sparkLayer.appendChild(dot);
  }
}

function renderRevealScreen(item, pullRecord) {
  itemName.textContent = item.name;

  const rarity = (item.rarity || 'common').toLowerCase();
  itemRarity.textContent = item.rarity;
  itemRarity.className = `rarity-tag ${rarity}`;
  mediaWrapper.className = 'media-container';
  unlockBadge.classList.toggle('hidden', !pullRecord?.is_new_unlock);
  scanlineOverlay.classList.toggle('hidden', rarity === 'common');

  if (pullRecord) {
    state.pulls.unshift(pullRecord);
    state.pityCount = rarity === 'common' ? state.pityCount + 1 : 0;
    renderSummary();
    renderVault();
    renderHistory();
  }

  mountCollectibleMedia({
    videoEl: videoPlayer,
    imageEl: revealImage,
    item,
    errorType: 'media_load_error',
    extraErrorContext: { code: pendingClaimCode }
  });

  applyRarityGlow(mediaWrapper, rarity);

  const hasConfetti = typeof window.confetti === 'function';
  if (rarity === 'rare') {
    spawnSparks(16);
    if (hasConfetti) {
      window.confetti({ particleCount: 50, spread: 65, origin: { y: 0.65 } });
    }
  } else if (rarity === 'secret' || rarity === 'chase') {
    spawnSparks(24);
    if (hasConfetti) {
      window.confetti({
        particleCount: 120,
        spread: 100,
        origin: { y: 0.6 },
        colors: ['#fbbf24', '#ec4899', '#8b5cf6', '#ffffff']
      });
    }
  } else {
    spawnSparks(10);
    if (hasConfetti) {
      window.confetti({ particleCount: 20, spread: 40, origin: { y: 0.7 } });
    }
  }

  revealArea.classList.remove('hidden');
}

function resetForm() {
  isUnboxing = false;
  pendingItemData = null;
  pendingPullRecord = null;
  pendingClaimCode = '';

  boxElement.className = 'blind-box';
  tapHint.textContent = 'Tap to open your box!';

  claimBtn.disabled = false;
  claimBtn.textContent = 'Claim & Open';

  clearMediaElements(videoPlayer, revealImage);
  scanlineOverlay.classList.add('hidden');
  sparkLayer.replaceChildren();

  codeInput.value = '';
  setStatus('', '');
  renderDailyFreeCard();
  revealArea.classList.add('hidden');
  claimForm.classList.remove('hidden');
}
