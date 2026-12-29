import catalog from './catalog.json';
import { verifyFirebaseToken, upsertUserFromClaims, linkLegacyAccount } from './auth.js';
import {
  PITY_THRESHOLD,
  normalizeTimeZone,
  getDayInfoForTimezone,
  computePityCount,
  selectPullPool,
  rollItem
} from './game.js';
import {
  GLOBAL_DAILY_XP_CAP,
  DAILY_FIRST_WIN_BONUS,
  MODE_CAPS,
  listArenaGames,
  isDailyArenaRewardsEnabled,
  isEquippedCompanionEnabled,
  validateArenaSubmission,
  calculatePointsAward,
  isAvatarUnlocked
} from './arena.js';

function getRequestTimeZone(request) {
  const raw = request.headers.get("X-User-Timezone");
  if (!raw || !raw.trim()) return null;
  return normalizeTimeZone(raw);
}

function resolveUserTimeZone(userRecord, request) {
  if (userRecord?.timezone) {
    return normalizeTimeZone(userRecord.timezone);
  }
  return getRequestTimeZone(request) || "UTC";
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. Handle CORS Preflight (OPTIONS)
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, X-User-Timezone",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
        }
      });
    }

    // 2. API GET Endpoints (must run before static assets fallback)
    if (request.method === "GET" && url.pathname === "/api/bootstrap") {
      return handleBootstrap(request, url, env);
    }

    if (request.method === "GET" && url.pathname === "/api/arena/status") {
      return handleArenaStatus(request, url, env);
    }

    // 3. Serve static assets for non-API GET / HEAD requests
    if (request.method === "GET" || request.method === "HEAD") {
      if (env.ASSETS) {
        const assetResponse = await env.ASSETS.fetch(request);
        const contentType = assetResponse.headers.get("Content-Type") || "";
        if (contentType.includes("text/html")) {
          const headers = new Headers(assetResponse.headers);
          headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
          return new Response(assetResponse.body, {
            status: assetResponse.status,
            statusText: assetResponse.statusText,
            headers
          });
        }
        return assetResponse;
      }
      return createJsonResponse({ error: "Static assets not configured" }, 500);
    }

    // 4. Handle background client error telemetry
    if (request.method === "POST" && url.pathname === "/api/client-error") {
      return handleClientError(request);
    }

    // 5. Route remaining POST /api/* endpoints
    if (request.method !== "POST") {
      return createJsonResponse({ error: "Method Not Allowed" }, 405);
    }

    if (url.pathname === "/api/pull") {
      return handlePull(request, url, env);
    }

    if (url.pathname === "/api/pull/daily-free") {
      return handleDailyFreePull(request, env);
    }

    if (url.pathname === "/api/auth/link-legacy") {
      return handleLinkLegacy(request, env);
    }

    if (url.pathname === "/api/arena/avatar") {
      return handleArenaAvatar(request, url, env);
    }

    if (url.pathname === "/api/arena/submit") {
      return handleArenaSubmit(request, url, env);
    }

    return createJsonResponse({ error: "Endpoint not found" }, 404);
  }
};

async function handleClientError(request) {
  const raw = await request.text().catch(() => "");
  if (raw && raw.length <= 2048) {
    try {
      const payload = JSON.parse(raw);
      if (payload && typeof payload === "object" && !Array.isArray(payload)) {
        console.warn("Client Error:", {
          type: typeof payload.type === "string" ? payload.type.slice(0, 64) : "unknown",
          itemId: typeof payload.itemId === "string" ? payload.itemId.slice(0, 64) : undefined,
          media: typeof payload.media === "string" ? payload.media.slice(0, 200) : undefined
        });
      }
    } catch {
      // Ignore malformed telemetry
    }
  }
  return new Response(null, {
    status: 204,
    headers: { "Access-Control-Allow-Origin": "*" }
  });
}

/**
 * Resolves the active user from either a Firebase Bearer JWT or (when allowed) a ?u= legacy token.
 */
async function resolveRequestUser(request, url, env, { allowLegacyToken = true } = {}) {
  const authResult = await verifyFirebaseToken(request, env);
  if (authResult.provided && !authResult.ok) {
    return { ok: false, response: createJsonResponse({ error: authResult.error }, authResult.status) };
  }

  if (authResult.ok) {
    const user = await upsertUserFromClaims(env.DB, authResult.claims, getRequestTimeZone(request));
    return { ok: true, user, claims: authResult.claims, authMethod: "firebase" };
  }

  const userAccessToken = allowLegacyToken ? url.searchParams.get("u")?.trim() || null : null;
  if (userAccessToken) {
    const user = await env.DB.prepare(
      `SELECT id, firebase_uid, email, display_name, avatar_url, account_type, is_anonymous, timezone, timezone_updated_at_utc
       FROM users WHERE access_token = ?`
    ).bind(userAccessToken).first();

    if (!user) {
      return { ok: false, response: createJsonResponse({ error: "Invalid user access token" }, 403) };
    }
    return { ok: true, user, claims: null, authMethod: "legacy" };
  }

  return { ok: true, user: null, claims: null, authMethod: null };
}

async function handleBootstrap(request, url, env) {
  try {
    const resolved = await resolveRequestUser(request, url, env);
    if (!resolved.ok) return resolved.response;

    const userRecord = resolved.user;
    let pulls = [];

    if (userRecord) {
      const pullsResult = await env.DB.prepare(
        `SELECT id, claim_code, catalog_item_id, rarity, is_new_unlock, created_at_utc
         FROM pulls
         WHERE user_id = ?
         ORDER BY created_at_utc DESC`
      ).bind(userRecord.id).all();

      pulls = pullsResult?.results || [];
    }

    const userTimeZone = resolveUserTimeZone(userRecord, request);
    const dailyFreePull = await getDailyFreePullStatus(env.DB, userRecord, userTimeZone);

    return createJsonResponse({
      seriesId: catalog.seriesId,
      seriesName: catalog.seriesName || "Celestial Snack-Animals Series 1",
      pityThreshold: PITY_THRESHOLD,
      features: {
        dailyArenaRewards: isDailyArenaRewardsEnabled(env),
        equippedCompanion: isEquippedCompanionEnabled(env)
      },
      user: userRecord
        ? {
            id: userRecord.id,
            firebaseUid: userRecord.firebase_uid || null,
            email: userRecord.email || null,
            displayName: userRecord.display_name || null,
            avatarUrl: userRecord.avatar_url || null,
            accountType: userRecord.account_type,
            isAnonymous: Boolean(userRecord.is_anonymous),
            timezone: userTimeZone
          }
        : null,
      dailyFreePull,
      catalog: catalog.items,
      pulls,
      pityCount: computePityCount(pulls)
    }, 200);
  } catch (err) {
    console.error("Bootstrap Error:", err);
    return createJsonResponse({ error: "Internal Server Error" }, 500);
  }
}

async function handleLinkLegacy(request, env) {
  try {
    const authResult = await verifyFirebaseToken(request, env);
    if (!authResult.provided || !authResult.ok) {
      return createJsonResponse(
        { error: authResult.error || "Authentication required" },
        authResult.status || 401
      );
    }

    const body = await request.json().catch(() => null);
    const result = await linkLegacyAccount(env.DB, authResult.claims, body?.legacyToken);
    if (!result.ok) {
      return createJsonResponse({ error: result.error }, result.status);
    }

    return createJsonResponse(result, 200);
  } catch (err) {
    console.error("Link Legacy Error:", err);
    return createJsonResponse({ error: "Internal Server Error" }, 500);
  }
}

async function handlePull(request, url, env) {
  try {
    const resolved = await resolveRequestUser(request, url, env);
    if (!resolved.ok) return resolved.response;

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return createJsonResponse({ error: "Invalid request payload" }, 400);
    }

    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    if (!code) {
      return createJsonResponse({ error: "Claim code is required" }, 400);
    }

    // Fetch and validate redemption code from `claim_codes`
    const claimCodeRecord = await env.DB.prepare(
      "SELECT * FROM claim_codes WHERE code = ?"
    ).bind(code).first();

    if (!claimCodeRecord) {
      return createJsonResponse({ error: "Invalid claim code" }, 404);
    }

    if (claimCodeRecord.is_claimed === 1) {
      return createJsonResponse({ error: "Code has already been claimed" }, 409);
    }

    if (!resolved.user) {
      return createJsonResponse(
        { error: "Sign in or use your collector access link to redeem this code." },
        401
      );
    }

    if (claimCodeRecord.user_id && claimCodeRecord.user_id !== resolved.user.id) {
      const msg = resolved.authMethod === "legacy"
        ? "This code is not assigned to your access link"
        : "This code is not assigned to your account";
      return createJsonResponse({ error: msg }, 403);
    }

    const targetUserId = resolved.user.id;
    const userTimeZone = resolveUserTimeZone(resolved.user, request);
    const { nowUtc, dayKey } = getDayInfoForTimezone(userTimeZone);
    const pullId = `pull_${crypto.randomUUID()}`;

    // Atomically claim code (guards against concurrent double-claims)
    const claimUpdate = await env.DB.prepare(
      "UPDATE claim_codes SET is_claimed = 1, claimed_at_utc = ? WHERE code = ? AND is_claimed = 0"
    ).bind(nowUtc, code).run();

    if (!claimUpdate.meta?.changes) {
      return createJsonResponse({ error: "Code has already been claimed" }, 409);
    }

    let pullResult;
    try {
      pullResult = await executePullForUser(
        env.DB,
        targetUserId,
        code,
        nowUtc,
        dayKey,
        pullId
      );
    } catch (pullErr) {
      await env.DB.prepare(
        "UPDATE claim_codes SET is_claimed = 0, claimed_at_utc = NULL WHERE code = ? AND claimed_at_utc = ?"
      ).bind(code, nowUtc).run().catch(() => {});
      throw pullErr;
    }

    return createJsonResponse({
      success: true,
      userId: targetUserId,
      item: pullResult.item,
      pull: pullResult.pull
    }, 200);
  } catch (err) {
    console.error("Worker Error:", err);
    return createJsonResponse({ error: "Internal Server Error" }, 500);
  }
}

async function handleDailyFreePull(request, env) {
  try {
    const authResult = await verifyFirebaseToken(request, env);
    if (!authResult.provided || !authResult.ok) {
      return createJsonResponse(
        { error: authResult.error || "Sign in with a registered account to claim your daily free pull." },
        authResult.status || 401
      );
    }

    if (authResult.claims.isAnonymous) {
      return createJsonResponse(
        { error: "Sign in with Google or Email to claim your daily free pull." },
        403
      );
    }

    const userRecord = await upsertUserFromClaims(env.DB, authResult.claims, getRequestTimeZone(request));
    const userTimeZone = resolveUserTimeZone(userRecord, request);
    const { nowUtc, dayKey, nextResetUtc, timeZone } = getDayInfoForTimezone(userTimeZone);
    const pullId = `pull_${crypto.randomUUID()}`;

    const claimInsert = await env.DB.prepare(
      `INSERT OR IGNORE INTO daily_free_claims (user_id, day_key, pull_id, claimed_at_utc)
       VALUES (?, ?, ?, ?)`
    ).bind(userRecord.id, dayKey, pullId, nowUtc).run();

    if (!claimInsert.meta?.changes) {
      return createJsonResponse(
        { error: "Daily free pull already claimed today. Come back after midnight!" },
        409
      );
    }

    let pullResult;
    try {
      pullResult = await executePullForUser(
        env.DB,
        userRecord.id,
        "DAILY_FREE",
        nowUtc,
        dayKey,
        pullId
      );
    } catch (pullErr) {
      await env.DB.prepare(
        "DELETE FROM daily_free_claims WHERE user_id = ? AND day_key = ? AND pull_id = ?"
      ).bind(userRecord.id, dayKey, pullId).run().catch(() => {});
      throw pullErr;
    }

    return createJsonResponse({
      success: true,
      userId: userRecord.id,
      item: pullResult.item,
      pull: pullResult.pull,
      dailyFreePull: {
        eligible: true,
        available: false,
        claimedToday: true,
        nextResetUtc,
        timeZone
      }
    }, 200);
  } catch (err) {
    console.error("Daily Free Pull Error:", err);
    return createJsonResponse({ error: "Internal Server Error" }, 500);
  }
}

async function getDailyFreePullStatus(db, userRecord, userTimeZone = "UTC") {
  const { dayKey, nextResetUtc, timeZone } = getDayInfoForTimezone(userTimeZone);
  const eligible = Boolean(
    userRecord && userRecord.firebase_uid && !userRecord.is_anonymous
  );

  if (!eligible) {
    return {
      eligible: false,
      available: false,
      claimedToday: false,
      nextResetUtc,
      timeZone
    };
  }

  const existingClaim = await db.prepare(
    "SELECT 1 FROM daily_free_claims WHERE user_id = ? AND day_key = ? LIMIT 1"
  ).bind(userRecord.id, dayKey).first();

  const claimedToday = Boolean(existingClaim);
  return {
    eligible: true,
    available: !claimedToday,
    claimedToday,
    nextResetUtc,
    timeZone
  };
}

async function executePullForUser(db, targetUserId, claimCodeLabel, nowUtc, dayKey, pullId) {
  // Check pity count (recent consecutive common pulls)
  const recentPulls = await db.prepare(
    "SELECT rarity FROM pulls WHERE user_id = ? ORDER BY created_at_utc DESC LIMIT ?"
  ).bind(targetUserId, PITY_THRESHOLD).all();

  const currentPity = computePityCount(recentPulls?.results || []);
  const pool = selectPullPool(catalog.items, currentPity, PITY_THRESHOLD);
  const rolledItem = rollItem(pool);

  // Determine whether this is the user's first unlock of this catalog item
  const existingUnlock = await db.prepare(
    "SELECT 1 FROM pulls WHERE user_id = ? AND catalog_item_id = ? LIMIT 1"
  ).bind(targetUserId, rolledItem.id).first();
  const isNewUnlock = existingUnlock ? 0 : 1;

  // Record pull in ledger
  await db.prepare(
    `INSERT INTO pulls (id, user_id, claim_code, catalog_item_id, rarity, is_new_unlock, created_at_utc, day_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    pullId,
    targetUserId,
    claimCodeLabel,
    rolledItem.id,
    rolledItem.rarity,
    isNewUnlock,
    nowUtc,
    dayKey
  ).run();

  return {
    item: rolledItem,
    pull: {
      id: pullId,
      claim_code: claimCodeLabel,
      catalog_item_id: rolledItem.id,
      rarity: rolledItem.rarity,
      is_new_unlock: isNewUnlock,
      created_at_utc: nowUtc
    }
  };
}

async function getArenaSnapshot(db, userRecord, userTimeZone, { rewardsEnabled, companionEnabled }) {
  const { dayKey, nextResetUtc, timeZone } = getDayInfoForTimezone(userTimeZone);
  const games = listArenaGames();
  const features = {
    dailyArenaRewards: rewardsEnabled,
    equippedCompanion: companionEnabled
  };

  if (!userRecord) {
    return {
      guest: true,
      features,
      starPoints: 0,
      defaultAvatarId: null,
      unlockedItemIds: [],
      dailyXp: rewardsEnabled
        ? {
            earned: 0,
            cap: GLOBAL_DAILY_XP_CAP,
            bonusAvailable: false,
            bonusAmount: DAILY_FIRST_WIN_BONUS,
            modeEarned: { solo: 0 },
            modeCap: { solo: MODE_CAPS.solo.dailyCap },
            nextResetUtc,
            timeZone
          }
        : null,
      bestScores: {},
      games
    };
  }

  const [userMeta, unlockedResult, bestScoresResult] = await Promise.all([
    rewardsEnabled || companionEnabled
      ? db.prepare("SELECT star_points, default_avatar_id FROM users WHERE id = ?")
          .bind(userRecord.id)
          .first()
      : Promise.resolve(null),
    companionEnabled
      ? db.prepare("SELECT DISTINCT catalog_item_id FROM pulls WHERE user_id = ?")
          .bind(userRecord.id)
          .all()
      : Promise.resolve({ results: [] }),
    db.prepare(
      `SELECT game_id, MAX(score) AS best_score
       FROM arena_scores
       WHERE user_id = ?
       GROUP BY game_id`
    ).bind(userRecord.id).all()
  ]);

  const unlockedItemIds = companionEnabled
    ? (unlockedResult?.results || []).map((row) => row.catalog_item_id)
    : [];
  const defaultAvatarId = companionEnabled ? userMeta?.default_avatar_id || null : null;
  const bestScores = {};
  for (const row of bestScoresResult?.results || []) {
    bestScores[row.game_id] = Number(row.best_score) || 0;
  }

  if (!rewardsEnabled) {
    return {
      guest: false,
      features,
      starPoints: 0,
      defaultAvatarId,
      unlockedItemIds,
      dailyXp: null,
      bestScores,
      games
    };
  }

  const [todayTotalsResult, bonusRow] = await Promise.all([
    db.prepare(
      `SELECT mode, COALESCE(SUM(star_points_awarded), 0) AS total_xp
       FROM arena_scores
       WHERE user_id = ? AND day_key = ?
       GROUP BY mode`
    ).bind(userRecord.id, dayKey).all(),
    db.prepare(
      `SELECT 1 FROM arena_scores
       WHERE user_id = ? AND day_key = ? AND is_daily_bonus = 1
       LIMIT 1`
    ).bind(userRecord.id, dayKey).first()
  ]);

  const modeEarned = { solo: 0 };
  let globalEarned = 0;

  for (const row of todayTotalsResult?.results || []) {
    const amount = Number(row.total_xp) || 0;
    modeEarned[row.mode] = amount;
    globalEarned += amount;
  }

  return {
    guest: false,
    features,
    starPoints: Number(userMeta?.star_points) || 0,
    defaultAvatarId,
    unlockedItemIds,
    dailyXp: {
      earned: globalEarned,
      cap: GLOBAL_DAILY_XP_CAP,
      bonusAvailable: !bonusRow,
      bonusAmount: DAILY_FIRST_WIN_BONUS,
      modeEarned,
      modeCap: { solo: MODE_CAPS.solo.dailyCap },
      nextResetUtc,
      timeZone
    },
    bestScores,
    games
  };
}

async function handleArenaStatus(request, url, env) {
  try {
    const resolved = await resolveRequestUser(request, url, env);
    if (!resolved.ok) return resolved.response;

    const userTimeZone = resolveUserTimeZone(resolved.user, request);
    const snapshot = await getArenaSnapshot(env.DB, resolved.user, userTimeZone, {
      rewardsEnabled: isDailyArenaRewardsEnabled(env),
      companionEnabled: isEquippedCompanionEnabled(env)
    });
    return createJsonResponse(snapshot, 200);
  } catch (err) {
    console.error("Arena Status Error:", err);
    return createJsonResponse({ error: "Internal Server Error" }, 500);
  }
}

async function handleArenaAvatar(request, url, env) {
  try {
    if (!isEquippedCompanionEnabled(env)) {
      return createJsonResponse({ error: "Equipped companion feature is currently disabled." }, 403);
    }

    const resolved = await resolveRequestUser(request, url, env);
    if (!resolved.ok) return resolved.response;
    if (!resolved.user) {
      return createJsonResponse({ error: "Sign in to set a default avatar." }, 401);
    }

    const body = await request.json().catch(() => null);
    const itemId = typeof body?.itemId === "string" ? body.itemId.trim() : "";
    if (!itemId) {
      return createJsonResponse({ error: "Avatar itemId is required." }, 400);
    }

    const catalogItem = catalog.items.find((item) => item.id === itemId);
    if (!catalogItem) {
      return createJsonResponse({ error: "Unknown figurine." }, 404);
    }

    const unlockedResult = await env.DB.prepare(
      "SELECT DISTINCT catalog_item_id FROM pulls WHERE user_id = ?"
    ).bind(resolved.user.id).all();
    const unlockedIds = new Set((unlockedResult?.results || []).map((r) => r.catalog_item_id));

    if (!isAvatarUnlocked(itemId, unlockedIds)) {
      return createJsonResponse({ error: "You can only equip figurines you have unlocked." }, 403);
    }

    await env.DB.prepare(
      "UPDATE users SET default_avatar_id = ?, updated_at_utc = ? WHERE id = ?"
    ).bind(itemId, new Date().toISOString(), resolved.user.id).run();

    return createJsonResponse({ success: true, defaultAvatarId: itemId }, 200);
  } catch (err) {
    console.error("Arena Avatar Error:", err);
    return createJsonResponse({ error: "Internal Server Error" }, 500);
  }
}

async function handleArenaSubmit(request, url, env) {
  try {
    const resolved = await resolveRequestUser(request, url, env);
    if (!resolved.ok) return resolved.response;
    if (!resolved.user) {
      return createJsonResponse({ error: "Sign in to save scores and earn Star Points." }, 401);
    }

    const body = await request.json().catch(() => null);
    const validation = validateArenaSubmission(body);
    if (!validation.ok) {
      return createJsonResponse({ error: validation.error }, 400);
    }

    const { gameId, mode, score, avatarItemId } = validation.value;
    const rewardsEnabled = isDailyArenaRewardsEnabled(env);
    const companionEnabled = isEquippedCompanionEnabled(env);
    const userTimeZone = resolveUserTimeZone(resolved.user, request);
    const { nowUtc, dayKey, nextResetUtc, timeZone } = getDayInfoForTimezone(userTimeZone);

    let safeAvatarId = null;
    if (companionEnabled && avatarItemId) {
      const unlockedResult = await env.DB.prepare(
        "SELECT DISTINCT catalog_item_id FROM pulls WHERE user_id = ?"
      ).bind(resolved.user.id).all();
      const unlockedIds = new Set((unlockedResult?.results || []).map((r) => r.catalog_item_id));
      safeAvatarId = isAvatarUnlocked(avatarItemId, unlockedIds) ? avatarItemId : null;
    }

    let modeEarnedToday = 0;
    let globalEarnedToday = 0;
    let claimedDailyBonus = false;

    if (rewardsEnabled) {
      const [todayTotalsResult, bonusRow] = await Promise.all([
        env.DB.prepare(
          `SELECT mode, COALESCE(SUM(star_points_awarded), 0) AS total_xp
           FROM arena_scores
           WHERE user_id = ? AND day_key = ?
           GROUP BY mode`
        ).bind(resolved.user.id, dayKey).all(),
        env.DB.prepare(
          `SELECT 1 FROM arena_scores
           WHERE user_id = ? AND day_key = ? AND is_daily_bonus = 1
           LIMIT 1`
        ).bind(resolved.user.id, dayKey).first()
      ]);

      for (const row of todayTotalsResult?.results || []) {
        const amount = Number(row.total_xp) || 0;
        globalEarnedToday += amount;
        if (row.mode === mode) modeEarnedToday = amount;
      }
      claimedDailyBonus = Boolean(bonusRow);
    }

    const award = calculatePointsAward({
      gameId,
      mode,
      score,
      modeEarnedToday,
      globalEarnedToday,
      claimedDailyBonus,
      rewardsEnabled
    });

    const scoreId = `arena_${crypto.randomUUID()}`;
    const isDailyBonus = award.bonusAwarded > 0 ? 1 : 0;

    const insertScoreStmt = env.DB.prepare(
      `INSERT INTO arena_scores (
         id, user_id, game_id, mode, score, star_points_awarded,
         is_daily_bonus, avatar_item_id, day_key, created_at_utc
       )
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      scoreId,
      resolved.user.id,
      gameId,
      mode,
      score,
      award.totalAwarded,
      isDailyBonus,
      safeAvatarId,
      dayKey,
      nowUtc
    );

    if (rewardsEnabled && award.totalAwarded > 0) {
      await env.DB.batch([
        insertScoreStmt,
        env.DB.prepare(
          `UPDATE users
           SET star_points = COALESCE(star_points, 0) + ?, updated_at_utc = ?
           WHERE id = ?`
        ).bind(award.totalAwarded, nowUtc, resolved.user.id)
      ]);
    } else {
      await insertScoreStmt.run();
    }

    const [updatedUser, bestRow] = await Promise.all([
      rewardsEnabled
        ? env.DB.prepare("SELECT star_points FROM users WHERE id = ?")
            .bind(resolved.user.id)
            .first()
        : Promise.resolve(null),
      env.DB.prepare("SELECT MAX(score) AS best_score FROM arena_scores WHERE user_id = ? AND game_id = ?")
        .bind(resolved.user.id, gameId)
        .first()
    ]);

    return createJsonResponse({
      success: true,
      features: {
        dailyArenaRewards: rewardsEnabled,
        equippedCompanion: companionEnabled
      },
      scoreId,
      gameId,
      mode,
      score,
      bestScore: Number(bestRow?.best_score) || score,
      pointsAwarded: award.totalAwarded,
      baseAwarded: award.baseAwarded,
      bonusAwarded: award.bonusAwarded,
      cappedByMode: award.cappedByMode,
      cappedByGlobal: award.cappedByGlobal,
      starPoints: rewardsEnabled ? Number(updatedUser?.star_points) || 0 : 0,
      dailyXp: rewardsEnabled
        ? {
            earned: award.globalEarnedAfter,
            cap: award.globalCap,
            bonusAvailable: !claimedDailyBonus && award.bonusAwarded === 0,
            bonusAmount: DAILY_FIRST_WIN_BONUS,
            modeEarned: { [mode]: award.modeEarnedAfter },
            modeCap: { [mode]: award.modeCap },
            nextResetUtc,
            timeZone
          }
        : null
    }, 200);
  } catch (err) {
    console.error("Arena Submit Error:", err);
    return createJsonResponse({ error: "Internal Server Error" }, 500);
  }
}

/**
 * Standard Response Builder
 */
function createJsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      "Access-Control-Allow-Origin": "*"
    }
  });
}
