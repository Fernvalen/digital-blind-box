import { createRemoteJWKSet, jwtVerify } from "jose";

const FIREBASE_JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

const jwks = createRemoteJWKSet(new URL(FIREBASE_JWKS_URL));

/**
 * Extracts and verifies a Firebase ID Token from the Authorization: Bearer header.
 * Returns:
 *   { provided: false, claims: null } when no Bearer header is present
 *   { provided: true, ok: true, claims } when valid
 *   { provided: true, ok: false, status, error } when invalid or unconfigured
 */
export async function verifyFirebaseToken(request, env) {
  const authHeader = request.headers.get("Authorization") || "";
  if (!authHeader) {
    return { provided: false, ok: false, claims: null };
  }

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return {
      provided: true,
      ok: false,
      status: 401,
      error: "Malformed Authorization header. Expected Bearer <token>."
    };
  }

  const projectId = (env.FIREBASE_PROJECT_ID || "").trim();
  if (!projectId || projectId === "REPLACE_WITH_FIREBASE_PROJECT_ID") {
    return {
      provided: true,
      ok: false,
      status: 503,
      error: "Firebase Auth is not configured on the server (set FIREBASE_PROJECT_ID in wrangler.toml)."
    };
  }

  const token = match[1].trim();
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId
    });

    if (typeof payload.sub !== "string" || !payload.sub) {
      return {
        provided: true,
        ok: false,
        status: 401,
        error: "Invalid Firebase token: missing subject."
      };
    }

    const isAnonymous = payload.firebase?.sign_in_provider === "anonymous";

    return {
      provided: true,
      ok: true,
      claims: {
        uid: payload.sub,
        email: typeof payload.email === "string" ? payload.email : null,
        displayName: typeof payload.name === "string" ? payload.name : null,
        avatarUrl: typeof payload.picture === "string" ? payload.picture : null,
        isAnonymous
      }
    };
  } catch (err) {
    console.warn("Firebase JWT verification failed:", err?.message || err);
    return {
      provided: true,
      ok: false,
      status: 401,
      error: "Invalid or expired Firebase authentication token."
    };
  }
}

/**
 * Upserts a user in D1 keyed by firebase_uid and returns the canonical user row.
 */
export async function upsertUserFromClaims(db, claims, timeZone = null) {
  const nowUtc = new Date().toISOString();
  const accountType = claims.isAnonymous ? "guest" : "registered";
  const newId = `usr_${claims.uid}`;
  const normalizedTz = typeof timeZone === "string" && timeZone.trim() ? timeZone.trim() : null;
  const tzUpdatedAt = normalizedTz ? nowUtc : null;

  await db
    .prepare(
      `INSERT INTO users (
         id, firebase_uid, email, display_name, avatar_url,
         account_type, is_anonymous, timezone, timezone_updated_at_utc,
         created_at_utc, updated_at_utc
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(firebase_uid) DO UPDATE SET
         email = COALESCE(excluded.email, users.email),
         display_name = COALESCE(excluded.display_name, users.display_name),
         avatar_url = COALESCE(excluded.avatar_url, users.avatar_url),
         account_type = excluded.account_type,
         is_anonymous = excluded.is_anonymous,
         timezone = CASE
           WHEN excluded.timezone IS NULL THEN users.timezone
           WHEN users.timezone IS NULL THEN excluded.timezone
           WHEN users.timezone != excluded.timezone
             AND (
               users.timezone_updated_at_utc IS NULL
               OR (julianday(excluded.updated_at_utc) - julianday(users.timezone_updated_at_utc)) >= 1.0
             )
             THEN excluded.timezone
           ELSE users.timezone
         END,
         timezone_updated_at_utc = CASE
           WHEN excluded.timezone IS NULL THEN users.timezone_updated_at_utc
           WHEN users.timezone IS NULL THEN excluded.updated_at_utc
           WHEN users.timezone != excluded.timezone
             AND (
               users.timezone_updated_at_utc IS NULL
               OR (julianday(excluded.updated_at_utc) - julianday(users.timezone_updated_at_utc)) >= 1.0
             )
             THEN excluded.updated_at_utc
           ELSE users.timezone_updated_at_utc
         END,
         updated_at_utc = excluded.updated_at_utc`
    )
    .bind(
      newId,
      claims.uid,
      claims.email,
      claims.displayName,
      claims.avatarUrl,
      accountType,
      claims.isAnonymous ? 1 : 0,
      normalizedTz,
      tzUpdatedAt,
      nowUtc,
      nowUtc
    )
    .run();

  return db
    .prepare(
      `SELECT id, firebase_uid, email, display_name, avatar_url, account_type, is_anonymous, timezone, timezone_updated_at_utc
       FROM users
       WHERE firebase_uid = ?`
    )
    .bind(claims.uid)
    .first();
}

/**
 * Converts a legacy ?u=<access_token> user row into the authenticated Firebase user,
 * either binding in place or atomically merging pulls and claim_codes.
 */
export async function linkLegacyAccount(db, claims, legacyToken) {
  const token = typeof legacyToken === "string" ? legacyToken.trim() : "";
  if (!token) {
    return { ok: false, status: 400, error: "Legacy token is required." };
  }

  const legacyUser = await db
    .prepare("SELECT id, firebase_uid FROM users WHERE access_token = ?")
    .bind(token)
    .first();

  if (!legacyUser) {
    return { ok: false, status: 404, error: "Legacy access token not found." };
  }

  if (legacyUser.firebase_uid) {
    if (legacyUser.firebase_uid === claims.uid) {
      return { ok: true, mode: "already_linked", userId: legacyUser.id };
    }
    return {
      ok: false,
      status: 409,
      error: "This legacy access link has already been claimed by another account."
    };
  }

  const existingFirebaseUser = await db
    .prepare("SELECT id FROM users WHERE firebase_uid = ?")
    .bind(claims.uid)
    .first();

  const nowUtc = new Date().toISOString();
  const accountType = claims.isAnonymous ? "guest" : "registered";

  if (!existingFirebaseUser) {
    // Case A: Bind the legacy row in place; pulls & claim_codes already reference users.id
    const updateRes = await db
      .prepare(
        `UPDATE users
         SET firebase_uid = ?, email = ?, display_name = ?, avatar_url = ?,
             account_type = ?, is_anonymous = ?, updated_at_utc = ?
         WHERE id = ? AND firebase_uid IS NULL`
      )
      .bind(
        claims.uid,
        claims.email,
        claims.displayName,
        claims.avatarUrl,
        accountType,
        claims.isAnonymous ? 1 : 0,
        nowUtc,
        legacyUser.id
      )
      .run();

    if (!updateRes.meta?.changes) {
      return { ok: false, status: 409, error: "Legacy account could not be linked." };
    }

    return { ok: true, mode: "bound_in_place", userId: legacyUser.id };
  }

  // Case B: Merge legacy pulls, claim_codes & daily_free_claims into the existing Firebase user atomically
  await db.batch([
    db
      .prepare("UPDATE pulls SET user_id = ? WHERE user_id = ?")
      .bind(existingFirebaseUser.id, legacyUser.id),
    db
      .prepare("UPDATE claim_codes SET user_id = ? WHERE user_id = ?")
      .bind(existingFirebaseUser.id, legacyUser.id),
    db
      .prepare("UPDATE OR IGNORE daily_free_claims SET user_id = ? WHERE user_id = ?")
      .bind(existingFirebaseUser.id, legacyUser.id),
    db
      .prepare("DELETE FROM daily_free_claims WHERE user_id = ?")
      .bind(legacyUser.id),
    db.prepare("DELETE FROM users WHERE id = ?").bind(legacyUser.id)
  ]);

  return { ok: true, mode: "merged", userId: existingFirebaseUser.id };
}
