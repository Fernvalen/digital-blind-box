import {
  isFirebaseConfigured,
  subscribeAuthState,
  authFetch,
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
} from '../auth.js';
import { state, setUserAccessToken } from './state.js';
import { clearDailyFreeTimer } from './unbox.js';

const landingView = document.getElementById('landing-view');
const appShell = document.getElementById('app-shell');
const landingSessionPill = document.getElementById('landing-session-pill');
const enterAppLabel = document.getElementById('enter-app-label');
const collectorBadge = document.getElementById('collector-badge');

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

let authMode = 'signin';
let enterAfterAuth = false;

export function closeTopbarMenu() {
  if (topbarMenuDropdown) {
    topbarMenuDropdown.classList.add('hidden');
  }
  if (topbarMenuBtn) {
    topbarMenuBtn.setAttribute('aria-expanded', 'false');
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

export function openAuthModal({ mode = 'signin', enterOnComplete = false } = {}) {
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
}

export function closeAuthModal() {
  if (!authModal) return;
  authModal.classList.add('hidden');
  setAuthError('');
}

export function initAuthUi({ bootstrapSession, enterApp }) {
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

  if (upgradeAccountBtn) {
    upgradeAccountBtn.addEventListener('click', () => {
      closeTopbarMenu();
      openAuthModal({ mode: 'upgrade', enterOnComplete: false });
    });
  }

  if (signoutBtn) {
    signoutBtn.addEventListener('click', async () => {
      closeTopbarMenu();
      clearDailyFreeTimer();
      setUserAccessToken(null);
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
            setUserAccessToken(null);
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
