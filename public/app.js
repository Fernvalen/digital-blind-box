import {
  isFirebaseConfigured,
  initAuth,
  getCurrentFirebaseUser,
  authFetch,
  captureLegacyTokenFromUrl
} from './auth.js';
import { state, setCatalog, getUserAccessToken } from './js/state.js';
import { initAuthUi, openAuthModal, closeTopbarMenu } from './js/auth-ui.js';
import { initUnbox, renderSummary, renderDailyFreeCard, setStatus } from './js/unbox.js';
import { initVault, renderVault } from './js/vault.js';
import { renderHistory } from './js/history.js';

// Persist ?u= access token for OAuth popups/redirects
captureLegacyTokenFromUrl();

const landingView = document.getElementById('landing-view');
const appShell = document.getElementById('app-shell');
const landingSessionPill = document.getElementById('landing-session-pill');
const landingThemeToggle = document.getElementById('landing-theme-toggle');
const landingThemeIconSun = document.getElementById('landing-theme-icon-sun');
const landingThemeIconMoon = document.getElementById('landing-theme-icon-moon');
const enterAppButtons = document.querySelectorAll('[data-enter-app]');

const viewTitle = document.getElementById('view-title');
const viewSubtitle = document.getElementById('view-subtitle');
const collectorBadge = document.getElementById('collector-badge');
const themeToggle = document.getElementById('theme-toggle');
const themeIconSun = document.getElementById('theme-icon-sun');
const themeIconMoon = document.getElementById('theme-icon-moon');

const navButtons = document.querySelectorAll('.nav-btn[data-tab]');
const viewSections = {
  UNBOX: document.getElementById('view-unbox'),
  VAULT: document.getElementById('view-vault'),
  HISTORY: document.getElementById('view-history')
};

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

function enterApp(bypassAuthGate = false) {
  if (!bypassAuthGate && isFirebaseConfigured() && !getCurrentFirebaseUser()) {
    openAuthModal({ mode: 'signin', enterOnComplete: true });
    return;
  }

  if (landingView) landingView.classList.add('hidden');
  if (appShell) appShell.classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'instant' });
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
  const legacyToken = getUserAccessToken();
  if (!getCurrentFirebaseUser() && legacyToken) {
    endpoint += `?u=${encodeURIComponent(legacyToken)}`;
  }

  try {
    const res = await authFetch(endpoint);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      if (res.status === 403) {
        collectorBadge.textContent = 'Invalid Token';
        if (landingSessionPill) landingSessionPill.textContent = 'Invalid Token';
        setStatus(errData.error || 'Invalid user access token.', 'error');
      }
      return;
    }

    const data = await res.json();
    state.seriesName = data.seriesName || state.seriesName;
    state.pityThreshold = data.pityThreshold || 10;
    setCatalog(data.catalog);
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

// Initialization
applyTheme(state.theme);

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

enterAppButtons.forEach((btn) => {
  btn.addEventListener('click', () => enterApp(false));
});

if (landingThemeToggle) {
  landingThemeToggle.addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });
}

themeToggle.addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  closeTopbarMenu();
});

initVault();
initUnbox({ openAuthModal, onSwitchTab: switchTab });
initAuthUi({ bootstrapSession, enterApp });
initAuth().catch((err) => console.warn('Auth init skipped:', err));
bootstrapSession();
