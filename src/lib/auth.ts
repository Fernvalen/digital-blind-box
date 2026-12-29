import type { Auth, User } from 'firebase/auth';

export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCDmH0EnX8azvcpyroM0MAV_VDblFIizFo',
  authDomain: 'mini-games-auth.firebaseapp.com',
  projectId: 'mini-games-auth',
  appId: '1:171935352106:web:e124b41a86664b3fc80a53'
};

export const LEGACY_TOKEN_STORAGE_KEY = 'cs_pending_legacy_token';

type AuthModules = typeof import('firebase/auth');

let sdkPromise: Promise<{ auth: Auth } & AuthModules> | null = null;
let authInstance: Auth | null = null;
let authModules: AuthModules | null = null;
let currentUser: User | null = null;
let authReady = false;
let profileSyncPromise: Promise<void> | null = null;
const listeners = new Set<(user: User | null) => void>();

export function isFirebaseConfigured(): boolean {
  return Boolean(
    FIREBASE_CONFIG.apiKey &&
      !FIREBASE_CONFIG.apiKey.startsWith('REPLACE_WITH_') &&
      FIREBASE_CONFIG.projectId &&
      !FIREBASE_CONFIG.projectId.startsWith('REPLACE_WITH_')
  );
}

/**
 * Captures ?u=<access_token> into sessionStorage so it survives route navigation and OAuth popups/redirects.
 */
export function captureLegacyTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const token = params.get('u')?.trim();
  if (token) {
    sessionStorage.setItem(LEGACY_TOKEN_STORAGE_KEY, token);
  }
  return sessionStorage.getItem(LEGACY_TOKEN_STORAGE_KEY) || null;
}

export function getPendingLegacyToken(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(LEGACY_TOKEN_STORAGE_KEY) || null;
}

export function clearPendingLegacyToken(): void {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
}

function notifyAuthListeners(user: User | null): void {
  listeners.forEach((cb) => {
    try {
      cb(user);
    } catch (err) {
      console.error('Auth listener error:', err);
    }
  });
}

async function ensureAuthSdk(): Promise<{ auth: Auth } & AuthModules> {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase is not configured yet. Fill in FIREBASE_CONFIG in src/lib/auth.ts.');
  }
  if (authInstance && authModules) {
    return { auth: authInstance, ...authModules };
  }
  if (!sdkPromise) {
    sdkPromise = (async () => {
      const [appMod, authMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth')
      ]);

      const app =
        appMod.getApps().length > 0 ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);

      authInstance = auth;
      authModules = authMod;

      authMod.getRedirectResult(auth).catch((err: unknown) => {
        console.warn('Auth redirect result error:', err);
      });

      authMod.onAuthStateChanged(auth, async (user) => {
        if (profileSyncPromise) {
          await profileSyncPromise.catch(() => {});
        }
        currentUser = user || null;
        authReady = true;
        notifyAuthListeners(currentUser);
      });

      return { auth, ...authMod };
    })();
  }
  return sdkPromise;
}

export async function initAuth(): Promise<Auth | null> {
  if (!isFirebaseConfigured()) return null;
  const { auth } = await ensureAuthSdk();
  return auth;
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  listeners.add(callback);
  if (authReady) {
    try {
      callback(currentUser);
    } catch (err) {
      console.error('Auth listener error:', err);
    }
  }
  return () => {
    listeners.delete(callback);
  };
}

export function getCurrentFirebaseUser(): User | null {
  return currentUser;
}

export function isAuthReady(): boolean {
  return authReady;
}

export async function getValidIdToken(forceRefresh = false): Promise<string | null> {
  if (!currentUser) return null;
  return currentUser.getIdToken(forceRefresh);
}

/**
 * Fetch wrapper that attaches Authorization: Bearer <Firebase JWT> when signed in
 * and retries once with a force-refreshed token on 401.
 */
export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('X-User-Timezone')) {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) {
        headers.set('X-User-Timezone', tz);
      }
    } catch {
      // Ignore if Intl is unavailable
    }
  }
  const token = await getValidIdToken(false);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response = await fetch(url, { ...options, headers });

  if (response.status === 401 && currentUser) {
    const freshToken = await getValidIdToken(true);
    if (freshToken) {
      headers.set('Authorization', `Bearer ${freshToken}`);
      response = await fetch(url, { ...options, headers });
    }
  }

  return response;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const { auth, signInWithEmailAndPassword } = await ensureAuthSdk();
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function createAccountWithEmail(
  email: string,
  password: string,
  displayName = ''
): Promise<User> {
  const { auth, createUserWithEmailAndPassword, updateProfile } = await ensureAuthSdk();
  const trimmedName = displayName.trim();
  let releaseSync: (() => void) | undefined;
  if (trimmedName) {
    profileSyncPromise = new Promise<void>((resolve) => {
      releaseSync = resolve;
    });
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (trimmedName) {
      await updateProfile(cred.user, { displayName: trimmedName });
      await cred.user.getIdToken(true);
    }
    return cred.user;
  } finally {
    releaseSync?.();
    if (trimmedName) {
      profileSyncPromise = null;
    }
  }
}

export async function signInWithGoogle(): Promise<User | null> {
  const { auth, GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await ensureAuthSdk();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err: unknown) {
    const code = getErrorCode(err);
    console.warn('signInWithGoogle error:', code, err);
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function signInAsGuest(): Promise<User> {
  const { auth, signInAnonymously } = await ensureAuthSdk();
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export async function linkGuestWithGoogle(): Promise<User | null> {
  const { auth, GoogleAuthProvider, linkWithPopup, linkWithRedirect, signInWithCredential } =
    await ensureAuthSdk();
  if (!currentUser) throw new Error('No active session to link.');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await linkWithPopup(currentUser, provider);
    await cred.user.getIdToken(true);
    currentUser = cred.user;
    notifyAuthListeners(currentUser);
    return cred.user;
  } catch (err: unknown) {
    const code = getErrorCode(err);
    console.warn('linkGuestWithGoogle error:', code, err);
    if (code === 'auth/credential-already-in-use') {
      const existingCred = GoogleAuthProvider.credentialFromError(err as never);
      if (existingCred) {
        const signedIn = await signInWithCredential(auth, existingCred);
        return signedIn.user;
      }
      return signInWithGoogle();
    }
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await linkWithRedirect(currentUser, provider);
      return null;
    }
    throw err;
  }
}

export async function linkGuestWithEmail(email: string, password: string): Promise<User> {
  const { EmailAuthProvider, linkWithCredential } = await ensureAuthSdk();
  if (!currentUser) throw new Error('No active session to link.');
  const credential = EmailAuthProvider.credential(email.trim(), password);
  const cred = await linkWithCredential(currentUser, credential);
  await cred.user.getIdToken(true);
  currentUser = cred.user;
  notifyAuthListeners(currentUser);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  if (!isFirebaseConfigured()) return;
  const { auth, signOut } = await ensureAuthSdk();
  await signOut(auth);
}

function getErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  return '';
}

export function formatAuthError(err: unknown): string {
  const code = getErrorCode(err);
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Invalid email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return 'Pop-up was blocked by the browser. Please allow pop-ups or try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled in Firebase Console.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with the same email using a different sign-in method.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized in Firebase Console -> Authentication -> Settings.';
    case 'auth/credential-already-in-use':
      return 'This account is already linked to another user.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }
}
