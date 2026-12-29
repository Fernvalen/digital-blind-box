// ============================================================================
// Firebase Web App Configuration
// ============================================================================
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCDmH0EnX8azvcpyroM0MAV_VDblFIizFo",
  authDomain: "mini-games-auth.firebaseapp.com",
  projectId: "mini-games-auth",
  appId: "1:171935352106:web:e124b41a86664b3fc80a53"
};

const FIREBASE_SDK_VERSION = "11.1.0";
const LEGACY_TOKEN_STORAGE_KEY = "cs_pending_legacy_token";

let sdkPromise = null;
let authInstance = null;
let authModules = null;
let currentUser = null;
let profileSyncPromise = null;
const listeners = new Set();

export function isFirebaseConfigured() {
  return Boolean(
    FIREBASE_CONFIG.apiKey &&
      !FIREBASE_CONFIG.apiKey.startsWith("REPLACE_WITH_") &&
      FIREBASE_CONFIG.projectId &&
      !FIREBASE_CONFIG.projectId.startsWith("REPLACE_WITH_")
  );
}

/**
 * Captures ?u=<access_token> into sessionStorage so it survives OAuth popups/redirects.
 */
export function captureLegacyTokenFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("u")?.trim();
  if (token) {
    sessionStorage.setItem(LEGACY_TOKEN_STORAGE_KEY, token);
  }
  return sessionStorage.getItem(LEGACY_TOKEN_STORAGE_KEY) || null;
}

export function getPendingLegacyToken() {
  return sessionStorage.getItem(LEGACY_TOKEN_STORAGE_KEY) || null;
}

export function clearPendingLegacyToken() {
  sessionStorage.removeItem(LEGACY_TOKEN_STORAGE_KEY);
}

function notifyAuthListeners(user) {
  listeners.forEach((cb) => {
    try {
      cb(user);
    } catch (err) {
      console.error("Auth listener error:", err);
    }
  });
}

async function ensureAuthSdk() {
  if (!isFirebaseConfigured()) {
    throw new Error("Firebase is not configured yet. Fill in FIREBASE_CONFIG in public/auth.js.");
  }
  if (authInstance && authModules) {
    return { auth: authInstance, ...authModules };
  }
  if (!sdkPromise) {
    sdkPromise = (async () => {
      const [appMod, authMod] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}/firebase-auth.js`)
      ]);

      const app =
        appMod.getApps().length > 0 ? appMod.getApp() : appMod.initializeApp(FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);

      authInstance = auth;
      authModules = authMod;

      // Resolve any pending Google OAuth redirect result
      authMod.getRedirectResult(auth).catch((err) => {
        console.warn("Auth redirect result error:", err);
      });

      authMod.onAuthStateChanged(auth, async (user) => {
        if (profileSyncPromise) {
          await profileSyncPromise.catch(() => {});
        }
        currentUser = user || null;
        notifyAuthListeners(currentUser);
      });

      return { auth, ...authMod };
    })();
  }
  return sdkPromise;
}

export async function initAuth() {
  if (!isFirebaseConfigured()) {
    return null;
  }
  const { auth } = await ensureAuthSdk();
  return auth;
}

export function subscribeAuthState(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function getCurrentFirebaseUser() {
  return currentUser;
}

export async function getValidIdToken(forceRefresh = false) {
  if (!currentUser) return null;
  return currentUser.getIdToken(forceRefresh);
}

/**
 * Fetch wrapper that attaches Authorization: Bearer <Firebase JWT> when signed in
 * and retries once with a force-refreshed token on 401.
 */
export async function authFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (!headers.has("X-User-Timezone")) {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) {
        headers.set("X-User-Timezone", tz);
      }
    } catch {
      // Ignore if Intl is unavailable
    }
  }
  const token = await getValidIdToken(false);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response = await fetch(url, { ...options, headers });

  if (response.status === 401 && currentUser) {
    const freshToken = await getValidIdToken(true);
    if (freshToken) {
      headers.set("Authorization", `Bearer ${freshToken}`);
      response = await fetch(url, { ...options, headers });
    }
  }

  return response;
}

export async function signInWithEmail(email, password) {
  const { auth, signInWithEmailAndPassword } = await ensureAuthSdk();
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function createAccountWithEmail(email, password, displayName = "") {
  const { auth, createUserWithEmailAndPassword, updateProfile } = await ensureAuthSdk();
  const trimmedName = displayName.trim();
  let releaseSync = null;
  if (trimmedName) {
    profileSyncPromise = new Promise((resolve) => {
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
    if (releaseSync) {
      releaseSync();
      profileSyncPromise = null;
    }
  }
}

export async function signInWithGoogle() {
  const { auth, GoogleAuthProvider, signInWithPopup, signInWithRedirect } = await ensureAuthSdk();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err) {
    console.warn("signInWithGoogle error:", err?.code, err?.message);
    if (
      err?.code === "auth/popup-blocked" ||
      err?.code === "auth/operation-not-supported-in-this-environment"
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  }
}

export async function signInAsGuest() {
  const { auth, signInAnonymously } = await ensureAuthSdk();
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export async function linkGuestWithGoogle() {
  const {
    auth,
    GoogleAuthProvider,
    linkWithPopup,
    linkWithRedirect,
    signInWithCredential
  } = await ensureAuthSdk();
  if (!currentUser) throw new Error("No active session to link.");
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  try {
    const cred = await linkWithPopup(currentUser, provider);
    await cred.user.getIdToken(true);
    currentUser = cred.user;
    notifyAuthListeners(currentUser);
    return cred.user;
  } catch (err) {
    console.warn("linkGuestWithGoogle error:", err?.code, err?.message);
    if (err?.code === "auth/credential-already-in-use") {
      const existingCred = GoogleAuthProvider.credentialFromError(err);
      if (existingCred) {
        const signedIn = await signInWithCredential(auth, existingCred);
        return signedIn.user;
      }
      return signInWithGoogle();
    }
    if (
      err?.code === "auth/popup-blocked" ||
      err?.code === "auth/operation-not-supported-in-this-environment"
    ) {
      await linkWithRedirect(currentUser, provider);
      return null;
    }
    throw err;
  }
}

export async function linkGuestWithEmail(email, password) {
  const { EmailAuthProvider, linkWithCredential } = await ensureAuthSdk();
  if (!currentUser) throw new Error("No active session to link.");
  const credential = EmailAuthProvider.credential(email.trim(), password);
  const cred = await linkWithCredential(currentUser, credential);
  await cred.user.getIdToken(true);
  currentUser = cred.user;
  notifyAuthListeners(currentUser);
  return cred.user;
}

export async function signOutUser() {
  if (!isFirebaseConfigured()) return;
  const { auth, signOut } = await ensureAuthSdk();
  await signOut(auth);
}

export function formatAuthError(err) {
  const code = err?.code || "";
  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Invalid email or password.";
    case "auth/email-already-in-use":
      return "An account with this email already exists.";
    case "auth/weak-password":
      return "Password must be at least 6 characters.";
    case "auth/popup-closed-by-user":
      return "Sign-in popup was closed before completing.";
    case "auth/popup-blocked":
      return "Pop-up was blocked by the browser. Please allow pop-ups or try again.";
    case "auth/operation-not-allowed":
      return "This sign-in provider is not enabled in Firebase Console.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with the same email using a different sign-in method.";
    case "auth/unauthorized-domain":
      return "This domain is not authorized in Firebase Console -> Authentication -> Settings.";
    case "auth/credential-already-in-use":
      return "This account is already linked to another user.";
    default:
      return err?.message || "Authentication failed. Please try again.";
  }
}
