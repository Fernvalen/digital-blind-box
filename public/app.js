import {
  isFirebaseConfigured,
  initAuth,
  subscribeAuthState,
  getCurrentFirebaseUser,
  authFetch,
  captureLegacyTokenFromUrl,
  getPendingLegacyToken,
  clearPendingLegacyToken,
  signInWithEmail,
  createAccountWithEmail,
  signInWithGoogle,
  signInAsGuest,
  linkGuestWithGoogle,
  linkGuestWithEmail,
  signOutUser,
  formatAuthError
} from './auth.js';

// Extract ?u= access token from URL parameters on page load and persist for OAuth flows
const urlParams = new URLSearchParams(window.location.search);
let userAccessToken = urlParams.get('u');
captureLegacyTokenFromUrl();

// App State
const state = {
  activeTab: 'UNBOX',
  theme: localStorage.getItem('cs_theme') || 'dark',
  vaultFilter: 'all',
  seriesName: 'Celestial Snack-Animals Series 1',
  pityThreshold: 10,
  pityCount: 0,
  user: null,
  dailyFreePull: null,
  catalog: [],
  pulls: []
};

// Unboxing Flow State
let pendingItemData = null;
let pendingPullRecord = null;
let pendingClaimCode = '';
let isUnboxing = false;

// DOM Elements
const landingView = document.getElementById('landing-view');
const appShell = document.getElementById('app-shell');
const landingSessionPill = document.getElementById('landing-session-pill');
const enterAppLabel = document.getElementById('enter-app-label');
const landingThemeToggle = document.getElementById('landing-theme-toggle');
const landingThemeIconSun = document.getElementById('landing-theme-icon-sun');
const landingThemeIconMoon = document.getElementById('landing-theme-icon-moon');
const enterAppButtons = document.querySelectorAll('[data-enter-app]');

const upgradeAccountBtn = document.getElementById('upgrade-account-btn');
const signoutBtn = document.getElementById('signout-btn');
const topbarMenuBtn = document.getElementById('topbar-menu-btn');
const topbarMenuDropdown = document.getElementById('topbar-menu-dropdown');

const authModal = document.getElementById('auth-modal');
const authModalTitle = document.getElementById('auth-modal-title');
const authCloseBtn = document.getElementById('auth-close-btn');
const authLegacyBanner = document.getElementById('auth-legacy-banner');
const authUnconfiguredBanner = document.getElementById('auth-unconfigured-banner');
const authTabSignin = document.getElementById('auth-tab-signin');
const authTabSignup = document.getElementById('auth-tab-signup');
const authForm = document.getElementById('auth-form');
const authNameGroup = document.getElementById('auth-name-group');
const authNameInput = document.getElementById('auth-name-input');
const authEmailInput = document.getElementById('auth-email-input');
const authPasswordInput = document.getElementById('auth-password-input');
const authErrorMsg = document.getElementById('auth-error-msg');
const authSubmitBtn = document.getElementById('auth-submit-btn');
const authGoogleBtn = document.getElementById('auth-google-btn');
const authGuestBtn = document.getElementById('auth-guest-btn');

let authMode = 'signin'; // 'signin' | 'signup' | 'upgrade'
let enterAfterAuth = false;

const viewTitle = document.getElementById('view-title');
const viewSubtitle = document.getElementById('view-subtitle');
const collectorBadge = document.getElementById('collector-badge');
const pityPill = document.getElementById('pity-pill');
const themeToggle = document.getElementById('theme-toggle');
const themeIconSun = document.getElementById('theme-icon-sun');
const themeIconMoon = document.getElementById('theme-icon-moon');

const navButtons = document.querySelectorAll('.nav-btn[data-tab]');
const viewSections = {
  UNBOX: document.getElementById('view-unbox'),
  VAULT: document.getElementById('view-vault'),
  HISTORY: document.getElementById('view-history')
};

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

const vaultProgressText = document.getElementById('vault-progress-text');
const vaultGrid = document.getElementById('vault-grid');
const filterPills = document.querySelectorAll('.filter-pill[data-filter]');
const historyCountText = document.getElementById('history-count-text');
const historyList = document.getElementById('history-list');

const ratesModal = document.getElementById('rates-modal');
const ratesOpenBtn = document.getElementById('rates-open-btn');
const ratesCloseBtn = document.getElementById('rates-close-btn');

const vaultViewerModal = document.getElementById('vault-viewer-modal');
const vaultViewerCard = document.getElementById('vault-viewer-card');
const vaultViewerName = document.getElementById('vault-viewer-name');
const vaultViewerRarity = document.getElementById('vault-viewer-rarity');
const vaultViewerCount = document.getElementById('vault-viewer-count');
const vaultViewerMediaWrap = document.getElementById('vault-viewer-media-wrap');
const vaultViewerVideo = document.getElementById('vault-viewer-video');
const vaultViewerImage = document.getElementById('vault-viewer-image');
const vaultViewerClose = document.getElementById('vault-viewer-close');
const vaultViewerFullscreen = document.getElementById('vault-viewer-fullscreen');
const vaultViewerPrev = document.getElementById('vault-viewer-prev');
const vaultViewerNext = document.getElementById('vault-viewer-next');

let unlockedVaultEntries = [];
let activeViewerIndex = -1;
let lastViewerTrigger = null;

// Initialization
applyTheme(state.theme);
setupAuthListeners();
initAuth().catch((err) => console.warn('Auth init skipped:', err));
bootstrapSession();

// Event Listeners
navButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

enterAppButtons.forEach((btn) => {
  btn.addEventListener('click', () => enterApp(false));
});

if (landingThemeToggle) {
  landingThemeToggle.addEventListener('click', () => {
    const next = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });
}

themeToggle.addEventListener('click', () => {
  const next = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  closeTopbarMenu();
});

if (topbarMenuBtn && topbarMenuDropdown) {
  topbarMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = !topbarMenuDropdown.classList.contains('hidden');
    if (isOpen) {
      closeTopbarMenu();
    } else {
      topbarMenuDropdown.classList.remove('hidden');
      topbarMenuBtn.setAttribute('aria-expanded', 'true');
    }
  });

  document.addEventListener('click', (e) => {
    if (
      !topbarMenuDropdown.classList.contains('hidden') &&
      !topbarMenuDropdown.contains(e.target) &&
      e.target !== topbarMenuBtn
    ) {
      closeTopbarMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeTopbarMenu();
    }
  });
}

function closeTopbarMenu() {
  if (topbarMenuDropdown) {
    topbarMenuDropdown.classList.add('hidden');
  }
  if (topbarMenuBtn) {
    topbarMenuBtn.setAttribute('aria-expanded', 'false');
  }
}

filterPills.forEach((pill) => {
  pill.addEventListener('click', () => {
    state.vaultFilter = pill.dataset.filter;
    filterPills.forEach((p) => p.classList.toggle('active', p === pill));
    renderVault();
  });
});

if (dailyFreeBtn) {
  dailyFreeBtn.addEventListener('click', handleDailyFreePullClick);
}
claimBtn.addEventListener('click', startClaimProcess);
resetBtn.addEventListener('click', resetForm);
gotoVaultBtn.addEventListener('click', () => switchTab('VAULT'));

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

vaultViewerClose.addEventListener('click', closeVaultViewer);
vaultViewerModal.addEventListener('click', (event) => {
  if (event.target === vaultViewerModal) closeVaultViewer();
});
vaultViewerFullscreen.addEventListener('click', toggleViewerFullscreen);
vaultViewerPrev.addEventListener('click', () => stepVaultViewer(-1));
vaultViewerNext.addEventListener('click', () => stepVaultViewer(1));

document.addEventListener('keydown', (event) => {
  if (!vaultViewerModal.classList.contains('hidden')) {
    if (event.key === 'Escape') closeVaultViewer();
    else if (event.key === 'ArrowLeft') stepVaultViewer(-1);
    else if (event.key === 'ArrowRight') stepVaultViewer(1);
    return;
  }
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

function enterApp(bypassAuthGate = false) {
  if (
    !bypassAuthGate &&
    isFirebaseConfigured() &&
    !getCurrentFirebaseUser()
  ) {
    openAuthModal({ mode: 'signin', enterOnComplete: true });
    return;
  }

  if (landingView) {
    landingView.classList.add('hidden');
  }
  if (appShell) {
    appShell.classList.remove('hidden');
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
  if (state.activeTab === 'UNBOX' && codeInput && !codeInput.disabled) {
    codeInput.focus({ preventScroll: true });
  }
}

function setAuthError(msg) {
  if (!authErrorMsg) return;
  authErrorMsg.textContent = msg || '';
  authErrorMsg.className = msg ? 'status-msg status-error' : 'status-msg';
}

function setAuthMode(mode) {
  authMode = mode;
  const isSignup = mode === 'signup' || mode === 'upgrade';
  if (authTabSignin) {
    authTabSignin.classList.toggle('active', mode === 'signin');
    authTabSignin.setAttribute('aria-selected', String(mode === 'signin'));
    authTabSignin.classList.toggle('hidden', mode === 'upgrade');
  }
  if (authTabSignup) {
    authTabSignup.classList.toggle('active', isSignup);
    authTabSignup.setAttribute('aria-selected', String(isSignup));
  }
  if (authNameGroup) {
    authNameGroup.classList.toggle('hidden', mode !== 'signup');
  }
  if (authModalTitle) {
    authModalTitle.textContent =
      mode === 'upgrade' ? 'Save Your Guest Account' :
      mode === 'signup' ? 'Create Account' : 'Sign In to Collect';
  }
  if (authSubmitBtn) {
    authSubmitBtn.textContent =
      mode === 'upgrade' ? 'Link Account' :
      mode === 'signup' ? 'Create Account' : 'Sign In';
  }
  if (authGuestBtn) {
    authGuestBtn.classList.toggle('hidden', mode === 'upgrade');
  }
  if (authPasswordInput) {
    authPasswordInput.setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
  }
  setAuthError('');
}

function openAuthModal({ mode = 'signin', enterOnComplete = false } = {}) {
  if (!authModal) return;
  enterAfterAuth = enterOnComplete;
  setAuthMode(mode);

  const hasLegacy = Boolean(getPendingLegacyToken());
  if (authLegacyBanner) {
    authLegacyBanner.classList.toggle('hidden', !hasLegacy);
  }
  const configured = isFirebaseConfigured();
  if (authUnconfiguredBanner) {
    authUnconfiguredBanner.classList.toggle('hidden', configured);
  }

  authModal.classList.remove('hidden');
  if (authEmailInput) {
    authEmailInput.focus();
  }
}

function closeAuthModal() {
  if (!authModal) return;
  authModal.classList.add('hidden');
  setAuthError('');
}

function setupAuthListeners() {
  if (upgradeAccountBtn) {
    upgradeAccountBtn.addEventListener('click', () => {
      closeTopbarMenu();
      openAuthModal({ mode: 'upgrade', enterOnComplete: false });
    });
  }

  if (signoutBtn) {
    signoutBtn.addEventListener('click', async () => {
      closeTopbarMenu();
      userAccessToken = null;
      clearPendingLegacyToken();
      state.user = null;
      state.dailyFreePull = null;
      state.pulls = [];
      state.pityCount = 0;
      await signOutUser();
      if (landingSessionPill) {
        landingSessionPill.textContent = 'Guest Session';
        landingSessionPill.classList.remove('pill-accent');
        landingSessionPill.classList.add('pill-muted');
      }
      if (enterAppLabel) {
        enterAppLabel.textContent = 'Sign In to Collect';
      }
      if (collectorBadge) {
        collectorBadge.textContent = 'Guest Session';
      }
      if (appShell) appShell.classList.add('hidden');
      if (landingView) landingView.classList.remove('hidden');
    });
  }

  if (authCloseBtn) {
    authCloseBtn.addEventListener('click', closeAuthModal);
  }
  if (authModal) {
    authModal.addEventListener('click', (e) => {
      if (e.target === authModal) closeAuthModal();
    });
  }

  if (authTabSignin) {
    authTabSignin.addEventListener('click', () => setAuthMode('signin'));
  }
  if (authTabSignup) {
    authTabSignup.addEventListener('click', () => setAuthMode('signup'));
  }

  if (authForm) {
    authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = authEmailInput?.value || '';
      const password = authPasswordInput?.value || '';
      const displayName = authNameInput?.value || '';

      setAuthError('');
      if (!email.trim() || password.length < 6) {
        setAuthError('Enter a valid email and a password of at least 6 characters.');
        return;
      }

      authSubmitBtn.disabled = true;
      try {
        if (authMode === 'upgrade') {
          await linkGuestWithEmail(email, password);
        } else if (authMode === 'signup') {
          await createAccountWithEmail(email, password, displayName);
        } else {
          await signInWithEmail(email, password);
        }
        closeAuthModal();
      } catch (err) {
        setAuthError(formatAuthError(err));
      } finally {
        authSubmitBtn.disabled = false;
      }
    });
  }

  if (authGoogleBtn) {
    authGoogleBtn.addEventListener('click', async () => {
      setAuthError('');
      authGoogleBtn.disabled = true;
      try {
        if (authMode === 'upgrade') {
          await linkGuestWithGoogle();
        } else {
          await signInWithGoogle();
        }
        closeAuthModal();
      } catch (err) {
        setAuthError(formatAuthError(err));
      } finally {
        authGoogleBtn.disabled = false;
      }
    });
  }

  if (authGuestBtn) {
    authGuestBtn.addEventListener('click', async () => {
      setAuthError('');
      authGuestBtn.disabled = true;
      try {
        await signInAsGuest();
        closeAuthModal();
      } catch (err) {
        setAuthError(formatAuthError(err));
      } finally {
        authGuestBtn.disabled = false;
      }
    });
  }

  subscribeAuthState(async (firebaseUser) => {
    if (firebaseUser) {
      const pendingLegacy = getPendingLegacyToken();
      if (pendingLegacy) {
        try {
          const linkRes = await authFetch('/api/auth/link-legacy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ legacyToken: pendingLegacy })
          });
          if (linkRes.ok) {
            userAccessToken = null;
            clearPendingLegacyToken();
            if (window.location.search.includes('u=')) {
              history.replaceState({}, '', window.location.pathname);
            }
          }
        } catch (err) {
          console.warn('Legacy account link error:', err);
        }
      }

      if (signoutBtn) signoutBtn.classList.remove('hidden');
      if (upgradeAccountBtn) {
        upgradeAccountBtn.classList.toggle('hidden', !firebaseUser.isAnonymous);
      }
      if (enterAppLabel) enterAppLabel.textContent = 'Enter Collection';

      await bootstrapSession();
      if (enterAfterAuth) {
        enterAfterAuth = false;
        enterApp(true);
      }
    } else {
      if (signoutBtn) signoutBtn.classList.add('hidden');
      if (upgradeAccountBtn) upgradeAccountBtn.classList.add('hidden');
      if (enterAppLabel) enterAppLabel.textContent = 'Sign In to Collect';
      await bootstrapSession();
    }
  });
}

function applyTheme(theme) {
  state.theme = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', state.theme);
  localStorage.setItem('cs_theme', state.theme);
  themeIconSun.classList.toggle('hidden', state.theme === 'dark');
  themeIconMoon.classList.toggle('hidden', state.theme === 'light');
  if (landingThemeIconSun && landingThemeIconMoon) {
    landingThemeIconSun.classList.toggle('hidden', state.theme === 'dark');
    landingThemeIconMoon.classList.toggle('hidden', state.theme === 'light');
  }
}

function switchTab(tab) {
  if (!viewSections[tab]) return;
  state.activeTab = tab;

  Object.entries(viewSections).forEach(([key, el]) => {
    el.classList.toggle('hidden', key !== tab);
  });

  navButtons.forEach((btn) => {
    const isActive = btn.dataset.tab === tab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  if (tab === 'UNBOX') {
    viewTitle.textContent = 'Unbox Figurine';
    viewSubtitle.textContent = state.seriesName;
  } else if (tab === 'VAULT') {
    viewTitle.textContent = 'Collector Vault';
    viewSubtitle.textContent = 'Track unlocked zodiac snacks & duplicates';
    renderVault();
  } else if (tab === 'HISTORY') {
    viewTitle.textContent = 'Redemption History';
    viewSubtitle.textContent = 'Chronological ledger of claimed boxes';
    renderHistory();
  }
}

async function bootstrapSession() {
  let endpoint = '/api/bootstrap';
  if (!getCurrentFirebaseUser() && userAccessToken) {
    endpoint += `?u=${encodeURIComponent(userAccessToken)}`;
  }

  try {
    const res = await authFetch(endpoint);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      if (res.status === 403) {
        collectorBadge.textContent = 'Invalid Token';
        if (landingSessionPill) {
          landingSessionPill.textContent = 'Invalid Token';
        }
        setStatus(errData.error || 'Invalid user access token.', 'error');
      }
      return;
    }

    const data = await res.json();
    state.seriesName = data.seriesName || state.seriesName;
    state.pityThreshold = data.pityThreshold || 10;
    state.catalog = Array.isArray(data.catalog) ? data.catalog : [];
    state.pulls = Array.isArray(data.pulls) ? data.pulls : [];
    state.pityCount = Number.isFinite(data.pityCount) ? data.pityCount : 0;
    state.user = data.user || null;
    state.dailyFreePull = data.dailyFreePull || null;

    const sessionLabel = state.user
      ? state.user.isAnonymous
        ? 'Guest Account'
        : `Collector: ${state.user.displayName || state.user.email || state.user.id}`
      : 'Guest Session';
    collectorBadge.textContent = sessionLabel;
    if (landingSessionPill) {
      landingSessionPill.textContent = sessionLabel;
      landingSessionPill.classList.toggle('pill-accent', Boolean(state.user));
      landingSessionPill.classList.toggle('pill-muted', !state.user);
    }
    renderDailyFreeCard();
    renderSummary();
    renderVault();
    renderHistory();
  } catch {
    // Keep UI functional even if bootstrap fails transiently
  }
}

function renderSummary() {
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

  const catalogItem = state.catalog.find((c) => c.id === latest.catalog_item_id);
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

function renderVault() {
  const counts = new Map();
  for (const pull of state.pulls) {
    counts.set(pull.catalog_item_id, (counts.get(pull.catalog_item_id) || 0) + 1);
  }

  const uniqueOwned = counts.size;
  const totalCatalog = state.catalog.length;
  vaultProgressText.textContent = `${uniqueOwned} of ${totalCatalog} Figurines Unlocked`;

  const filtered = state.catalog.filter((item) => {
    const owned = counts.get(item.id) || 0;
    if (state.vaultFilter === 'owned') return owned > 0;
    if (state.vaultFilter === 'all') return true;
    return item.rarity === state.vaultFilter;
  });

  vaultGrid.replaceChildren();
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = 'No figurines match this filter yet.';
    vaultGrid.appendChild(empty);
    return;
  }

  unlockedVaultEntries = [];
  for (const item of filtered) {
    const ownedCount = counts.get(item.id) || 0;
    const card = document.createElement('article');
    card.className = `vault-card${ownedCount === 0 ? ' locked' : ''}`;

    const thumb = document.createElement('div');
    thumb.className = 'vault-thumb';
    const img = document.createElement('img');
    img.src = item.poster;
    img.alt = item.name;
    img.loading = 'lazy';
    thumb.appendChild(img);

    if (ownedCount > 0) {
      const badge = document.createElement('span');
      badge.className = ownedCount > 1 ? 'vault-count is-multiple' : 'vault-count';
      badge.textContent = `x${ownedCount}`;
      badge.title = `${ownedCount} owned`;
      badge.setAttribute('aria-label', `${ownedCount} owned`);
      thumb.appendChild(badge);

      const viewerIdx = unlockedVaultEntries.length;
      unlockedVaultEntries.push({ item, ownedCount });

      const thumbBtn = document.createElement('button');
      thumbBtn.type = 'button';
      thumbBtn.className = 'vault-thumb-btn';
      thumbBtn.setAttribute('aria-label', `View ${item.name} full screen`);
      thumbBtn.appendChild(thumb);
      thumbBtn.addEventListener('click', () => openVaultViewer(viewerIdx, thumbBtn));
      card.appendChild(thumbBtn);
    } else {
      card.appendChild(thumb);
    }

    const name = document.createElement('div');
    name.className = 'vault-name';
    name.textContent = item.name;

    const meta = document.createElement('div');
    meta.className = 'vault-meta';
    const sign = document.createElement('span');
    sign.className = 'vault-sign';
    sign.textContent = item.sign || 'Series 1';
    const rarity = document.createElement('span');
    rarity.className = `rarity-tag ${item.rarity}`;
    rarity.textContent = item.rarity;

    meta.appendChild(sign);
    meta.appendChild(rarity);

    card.appendChild(name);
    card.appendChild(meta);
    vaultGrid.appendChild(card);
  }
}

function openVaultViewer(index, triggerEl = null) {
  const entry = unlockedVaultEntries[index];
  if (!entry) return;

  activeViewerIndex = index;
  if (triggerEl) lastViewerTrigger = triggerEl;

  const { item, ownedCount } = entry;
  const rarity = (item.rarity || 'common').toLowerCase();

  vaultViewerName.textContent = item.name;
  vaultViewerRarity.textContent = rarity;
  vaultViewerRarity.className = `rarity-tag ${rarity}`;
  vaultViewerCount.textContent = `x${ownedCount}`;

  vaultViewerMediaWrap.className = 'media-container lightbox-media';
  if (rarity === 'rare') vaultViewerMediaWrap.classList.add('glow-rare');
  else if (rarity === 'secret' || rarity === 'chase') vaultViewerMediaWrap.classList.add('glow-secret');

  vaultViewerPrev.disabled = unlockedVaultEntries.length <= 1;
  vaultViewerNext.disabled = unlockedVaultEntries.length <= 1;

  vaultViewerVideo.pause();
  vaultViewerVideo.onerror = null;
  vaultViewerVideo.style.display = 'none';
  vaultViewerVideo.removeAttribute('src');
  vaultViewerVideo.removeAttribute('poster');
  vaultViewerImage.style.display = 'none';

  if (item.media) {
    vaultViewerVideo.style.display = 'block';
    vaultViewerVideo.poster = item.poster || '';
    vaultViewerVideo.src = item.media;
    vaultViewerVideo.load();
    vaultViewerVideo.onerror = () => {
      reportClientError({ type: 'vault_media_load_error', itemId: item.id, media: item.media });
      showVaultImageFallback(item);
    };
    const playPromise = vaultViewerVideo.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {});
    }
  } else {
    showVaultImageFallback(item);
  }

  vaultViewerModal.classList.remove('hidden');
  vaultViewerClose.focus();
}

function showVaultImageFallback(item) {
  vaultViewerVideo.style.display = 'none';
  vaultViewerVideo.removeAttribute('src');
  if (item.poster) {
    vaultViewerImage.src = item.poster;
    vaultViewerImage.alt = item.name || 'Collected figurine';
    vaultViewerImage.style.display = 'block';
  }
}

function stepVaultViewer(delta) {
  if (unlockedVaultEntries.length <= 1) return;
  const nextIndex = (activeViewerIndex + delta + unlockedVaultEntries.length) % unlockedVaultEntries.length;
  openVaultViewer(nextIndex);
}

function toggleViewerFullscreen() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else {
    vaultViewerCard.requestFullscreen().catch(() => {});
  }
}

function closeVaultViewer() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  vaultViewerVideo.pause();
  vaultViewerVideo.onerror = null;
  vaultViewerVideo.style.display = 'none';
  vaultViewerVideo.removeAttribute('src');
  vaultViewerVideo.removeAttribute('poster');
  vaultViewerVideo.load();

  vaultViewerImage.style.display = 'none';
  vaultViewerImage.removeAttribute('src');
  vaultViewerModal.classList.add('hidden');
  activeViewerIndex = -1;

  if (lastViewerTrigger && typeof lastViewerTrigger.focus === 'function') {
    lastViewerTrigger.focus();
  }
  lastViewerTrigger = null;
}

function renderHistory() {
  historyCountText.textContent = `${state.pulls.length} Redemption${state.pulls.length === 1 ? '' : 's'}`;
  historyList.replaceChildren();

  if (state.pulls.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = userAccessToken
      ? 'No boxes opened yet. Head to Unbox to redeem your first code!'
      : 'Open a box or visit with your collector link (?u=...) to view history.';
    historyList.appendChild(empty);
    return;
  }

  for (const pull of state.pulls) {
    const item = state.catalog.find((c) => c.id === pull.catalog_item_id);
    const row = document.createElement('div');
    row.className = 'history-row';

    const left = document.createElement('div');
    left.className = 'history-left';
    if (item?.poster) {
      const img = document.createElement('img');
      img.src = item.poster;
      img.alt = item.name;
      left.appendChild(img);
    }

    const textWrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'history-title';
    title.textContent = item ? item.name : pull.catalog_item_id;

    const sub = document.createElement('div');
    sub.className = 'history-sub';
    const dateLabel = pull.created_at_utc ? new Date(pull.created_at_utc).toLocaleString() : '';
    const sourceLabel = pull.claim_code === 'DAILY_FREE' ? 'Daily Free Pull' : pull.claim_code;
    sub.textContent = sourceLabel ? `${sourceLabel} • ${dateLabel}` : dateLabel;

    textWrap.appendChild(title);
    textWrap.appendChild(sub);
    left.appendChild(textWrap);

    const right = document.createElement('div');
    right.className = 'history-right';

    if (pull.is_new_unlock) {
      const newBadge = document.createElement('span');
      newBadge.className = 'unlock-badge';
      newBadge.textContent = 'NEW';
      right.appendChild(newBadge);
    }

    const rarity = document.createElement('span');
    const r = (pull.rarity || 'common').toLowerCase();
    rarity.className = `rarity-tag ${r}`;
    rarity.textContent = r;
    right.appendChild(rarity);

    row.appendChild(left);
    row.appendChild(right);
    historyList.appendChild(row);
  }
}

function formatClaimCode(value, { trailingDash = true } = {}) {
  const sanitized = value
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-/, '');

  const parts = sanitized.split('-');

  // If the user/paste already provided 3+ segments (e.g. BOX-EVA-57621A), preserve them
  if (parts.length >= 3) {
    const prefix = parts[0].slice(0, 3);
    const tag = parts[1].slice(0, 8);
    const suffix = parts.slice(2).join('').slice(0, 8);
    if (!suffix) {
      return trailingDash ? `${prefix}-${tag}-` : `${prefix}-${tag}`;
    }
    return `${prefix}-${tag}-${suffix}`;
  }

  // Otherwise auto-format raw input (3-4-N) while respecting an explicit first dash
  const clean = sanitized.replace(/-/g, '').slice(0, 16);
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

  let apiEndpoint = '/api/pull';
  if (!getCurrentFirebaseUser() && userAccessToken) {
    apiEndpoint += `?u=${encodeURIComponent(userAccessToken)}`;
  }

  let response;
  try {
    response = await authFetch(apiEndpoint, {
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
    const data = rawText ? JSON.parse(rawText) : {};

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

    pendingItemData = data.item;
    pendingPullRecord = data.pull || null;
    pendingClaimCode = code;

    if (pendingItemData.poster) {
      videoPlayer.poster = pendingItemData.poster;
    } else {
      videoPlayer.removeAttribute('poster');
    }
    if (pendingItemData.media) {
      videoPlayer.src = pendingItemData.media;
      videoPlayer.load();
    }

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

  // Update in-memory pulls, pity, vault, and history immediately
  if (pullRecord) {
    state.pulls.unshift(pullRecord);
    state.pityCount = rarity === 'common' ? state.pityCount + 1 : 0;
    renderSummary();
    renderVault();
    renderHistory();
  }

  // Play video if available, otherwise show poster directly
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
      playPromise.catch(() => {});
    }
  } else {
    showImageFallback(item);
  }

  const hasConfetti = typeof confetti === 'function';
  if (rarity === 'rare') {
    mediaWrapper.classList.add('glow-rare');
    spawnSparks(16);
    if (hasConfetti) {
      confetti({ particleCount: 50, spread: 65, origin: { y: 0.65 } });
    }
  } else if (rarity === 'secret' || rarity === 'chase') {
    mediaWrapper.classList.add('glow-secret');
    spawnSparks(24);
    if (hasConfetti) {
      confetti({
        particleCount: 120,
        spread: 100,
        origin: { y: 0.6 },
        colors: ['#fbbf24', '#ec4899', '#8b5cf6', '#ffffff']
      });
    }
  } else {
    spawnSparks(10);
    if (hasConfetti) {
      confetti({ particleCount: 20, spread: 40, origin: { y: 0.7 } });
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

  videoPlayer.pause();
  videoPlayer.onerror = null;
  videoPlayer.style.display = 'none';
  videoPlayer.removeAttribute('src');
  videoPlayer.removeAttribute('poster');
  videoPlayer.load();

  revealImage.style.display = 'none';
  revealImage.removeAttribute('src');
  scanlineOverlay.classList.add('hidden');
  sparkLayer.replaceChildren();

  codeInput.value = '';
  setStatus('', '');
  renderDailyFreeCard();
  revealArea.classList.add('hidden');
  claimForm.classList.remove('hidden');
  codeInput.focus();
}

let dailyFreeCountdownTimer = null;

function formatTimeUntilUtcReset(nextResetUtc) {
  if (!nextResetUtc) return '';
  const diffMs = Math.max(0, new Date(nextResetUtc).getTime() - Date.now());
  const totalMinutes = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`;
}

function renderDailyFreeCard() {
  if (!dailyFreeCard || !dailyFreeBtn || !dailyFreeBadge || !dailyFreeCopy) return;

  if (dailyFreeCountdownTimer) {
    clearInterval(dailyFreeCountdownTimer);
    dailyFreeCountdownTimer = null;
  }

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
  const updateCountdownText = () => {
    const remaining = formatTimeUntilUtcReset(info.nextResetUtc);
    dailyFreeCopy.textContent = remaining
      ? `You already claimed today's free pull. Resets in ${remaining} (UTC midnight).`
      : `You already claimed today's free pull. Come back after UTC midnight!`;
  };
  updateCountdownText();
  dailyFreeCountdownTimer = setInterval(updateCountdownText, 30000);
  dailyFreeBtn.disabled = true;
  dailyFreeBtn.textContent = 'Claimed Today';
  dailyFreeBtn.className = 'btn-secondary daily-free-btn';
}

async function handleDailyFreePullClick() {
  setStatus('', '');
  const info = state.dailyFreePull;

  if (!info || !info.eligible) {
    const isGuest = Boolean(state.user?.isAnonymous || getCurrentFirebaseUser()?.isAnonymous);
    openAuthModal({ mode: isGuest ? 'upgrade' : 'signin', enterOnComplete: false });
    return;
  }

  if (!info.available) {
    return;
  }

  dailyFreeBtn.disabled = true;
  dailyFreeBtn.textContent = 'Opening...';

  let response;
  try {
    response = await authFetch('/api/pull/daily-free', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    });
  } catch {
    setStatus('Unable to reach the server. Please check your connection and try again.', 'error');
    renderDailyFreeCard();
    return;
  }

  try {
    const rawText = await response.text();
    const data = rawText ? JSON.parse(rawText) : {};

    if (!response.ok) {
      if (response.status === 409 && state.dailyFreePull) {
        state.dailyFreePull = { ...state.dailyFreePull, available: false, claimedToday: true };
      }
      setStatus(data.error || 'Could not claim daily free pull.', 'error');
      renderDailyFreeCard();
      return;
    }

    if (!data?.item) {
      setStatus('Unexpected server response. Please try again.', 'error');
      renderDailyFreeCard();
      return;
    }

    if (data.dailyFreePull) {
      state.dailyFreePull = data.dailyFreePull;
    }

    pendingItemData = data.item;
    pendingPullRecord = data.pull || null;
    pendingClaimCode = 'DAILY_FREE';

    if (pendingItemData.poster) {
      videoPlayer.poster = pendingItemData.poster;
    } else {
      videoPlayer.removeAttribute('poster');
    }
    if (pendingItemData.media) {
      videoPlayer.src = pendingItemData.media;
      videoPlayer.load();
    }

    claimForm.classList.add('hidden');
    suspenseStage.classList.remove('hidden');
  } catch {
    setStatus('Something went wrong while processing your daily pull. Please try again.', 'error');
    renderDailyFreeCard();
  }
}

function toggleRatesModal(show) {
  ratesModal.classList.toggle('hidden', !show);
}

function setStatus(msg, type) {
  statusDiv.textContent = msg;
  statusDiv.className = `status-msg ${type ? 'status-' + type : ''}`;
}
