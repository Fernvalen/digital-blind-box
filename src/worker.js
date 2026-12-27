import catalog from './catalog.json';
import { verifyFirebaseToken, upsertUserFromClaims, linkLegacyAccount } from './auth.js';

const PITY_THRESHOLD = 10;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. Handle CORS Preflight (OPTIONS)
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
        }
      });
    }

    // 2. API GET Endpoints (must run before static assets fallback)
    if (request.method === "GET" && url.pathname === "/api/bootstrap") {
      return handleBootstrap(request, url, env);
    }

    // 3. Serve static assets for non-API GET / HEAD requests
    if (request.method === "GET" || request.method === "HEAD") {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return createJsonResponse({ error: "Static assets not configured" }, 500);
    }

    // 4. Handle background client error telemetry
    if (request.method === "POST" && url.pathname === "/api/client-error") {
      const payload = await request.json().catch(() => null);
      console.warn("Client Error:", payload);
      return new Response(null, {
        status: 204,
        headers: { "Access-Control-Allow-Origin": "*" }
      });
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

    return createJsonResponse({ error: "Endpoint not found" }, 404);
  }
};

async function handleBootstrap(request, url, env) {
  try {
    const authResult = await verifyFirebaseToken(request, env);
    if (authResult.provided && !authResult.ok) {
      return createJsonResponse({ error: authResult.error }, authResult.status);
    }

    const userAccessToken = url.searchParams.get("u")?.trim() || null;
    let userRecord = null;
    let pulls = [];

    if (authResult.ok) {
      userRecord = await upsertUserFromClaims(env.DB, authResult.claims);
    } else if (userAccessToken) {
      userRecord = await env.DB.prepare(
        `SELECT id, firebase_uid, email, display_name, avatar_url, account_type, is_anonymous
         FROM users WHERE access_token = ?`
      ).bind(userAccessToken).first();

      if (!userRecord) {
        return createJsonResponse({ error: "Invalid user access token" }, 403);
      }
    }

    if (userRecord) {
      const pullsResult = await env.DB.prepare(
        `SELECT id, claim_code, catalog_item_id, rarity, is_new_unlock, created_at_utc
         FROM pulls
         WHERE user_id = ?
         ORDER BY created_at_utc DESC`
      ).bind(userRecord.id).all();

      pulls = pullsResult?.results || [];
    }

    const dailyFreePull = await getDailyFreePullStatus(env.DB, userRecord);

    return createJsonResponse({
      seriesId: catalog.seriesId,
      seriesName: catalog.seriesName || "Celestial Snack-Animals Series 1",
      pityThreshold: PITY_THRESHOLD,
      user: userRecord
        ? {
            id: userRecord.id,
            firebaseUid: userRecord.firebase_uid || null,
            email: userRecord.email || null,
            displayName: userRecord.display_name || null,
            avatarUrl: userRecord.avatar_url || null,
            accountType: userRecord.account_type,
            isAnonymous: Boolean(userRecord.is_anonymous)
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
    const authResult = await verifyFirebaseToken(request, env);
    if (authResult.provided && !authResult.ok) {
      return createJsonResponse({ error: authResult.error }, authResult.status);
    }

    const userAccessToken = url.searchParams.get("u")?.trim() || null;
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

    // Validate user ownership via Firebase JWT or legacy ?u= access token
    let targetUserId = claimCodeRecord.user_id;

    if (authResult.ok) {
      const userRecord = await upsertUserFromClaims(env.DB, authResult.claims);
      if (claimCodeRecord.user_id && claimCodeRecord.user_id !== userRecord.id) {
        return createJsonResponse({ error: "This code is not assigned to your account" }, 403);
      }
      targetUserId = userRecord.id;
    } else if (userAccessToken) {
      const userRecord = await env.DB.prepare(
        "SELECT id FROM users WHERE access_token = ?"
      ).bind(userAccessToken).first();

      if (!userRecord) {
        return createJsonResponse({ error: "Invalid user access token" }, 403);
      }

      if (claimCodeRecord.user_id !== userRecord.id) {
        return createJsonResponse({ error: "This code is not assigned to your access link" }, 403);
      }

      targetUserId = userRecord.id;
    }

    const { nowUtc, dayKey } = getUtcDayInfo();
    const pullId = `pull_${crypto.randomUUID()}`;

    // Atomically claim code (guards against concurrent double-claims)
    const claimUpdate = await env.DB.prepare(
      "UPDATE claim_codes SET is_claimed = 1, claimed_at_utc = ? WHERE code = ? AND is_claimed = 0"
    ).bind(nowUtc, code).run();

    if (!claimUpdate.meta?.changes) {
      return createJsonResponse({ error: "Code has already been claimed" }, 409);
    }

    const { item: rolledItem, pull } = await executePullForUser(
      env.DB,
      targetUserId,
      code,
      nowUtc,
      dayKey,
      pullId
    );

    return createJsonResponse({
      success: true,
      userId: targetUserId,
      item: rolledItem,
      pull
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

    const userRecord = await upsertUserFromClaims(env.DB, authResult.claims);
    const { nowUtc, dayKey, nextResetUtc } = getUtcDayInfo();
    const pullId = `pull_${crypto.randomUUID()}`;

    const claimInsert = await env.DB.prepare(
      `INSERT OR IGNORE INTO daily_free_claims (user_id, day_key, pull_id, claimed_at_utc)
       VALUES (?, ?, ?, ?)`
    ).bind(userRecord.id, dayKey, pullId, nowUtc).run();

    if (!claimInsert.meta?.changes) {
      return createJsonResponse(
        { error: "Daily free pull already claimed today. Come back after UTC midnight!" },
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
        nextResetUtc
      }
    }, 200);
  } catch (err) {
    console.error("Daily Free Pull Error:", err);
    return createJsonResponse({ error: "Internal Server Error" }, 500);
  }
}

function getUtcDayInfo(date = new Date()) {
  const nowUtc = date.toISOString();
  const dayKey = nowUtc.split("T")[0];
  const nextMidnightMs = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate() + 1,
    0, 0, 0, 0
  );
  return {
    nowUtc,
    dayKey,
    nextResetUtc: new Date(nextMidnightMs).toISOString()
  };
}

async function getDailyFreePullStatus(db, userRecord) {
  const { dayKey, nextResetUtc } = getUtcDayInfo();
  const eligible = Boolean(
    userRecord && userRecord.firebase_uid && !userRecord.is_anonymous
  );

  if (!eligible) {
    return {
      eligible: false,
      available: false,
      claimedToday: false,
      nextResetUtc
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
    nextResetUtc
  };
}

async function executePullForUser(db, targetUserId, claimCodeLabel, nowUtc, dayKey, pullId) {
  // Check pity count (recent consecutive common pulls)
  const recentPulls = await db.prepare(
    "SELECT rarity FROM pulls WHERE user_id = ? ORDER BY created_at_utc DESC LIMIT ?"
  ).bind(targetUserId, PITY_THRESHOLD).all();

  const currentPity = computePityCount(recentPulls?.results || []);
  const guaranteedHighTier = currentPity >= PITY_THRESHOLD - 1;
  const pool = guaranteedHighTier
    ? catalog.items.filter((item) => item.rarity === "rare" || item.rarity === "secret")
    : catalog.items;

  // Roll item using CSPRNG against catalog weights
  const rolledItem = rollItem(pool.length > 0 ? pool : catalog.items);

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

function computePityCount(pulls) {
  let count = 0;
  for (const pull of pulls) {
    if ((pull.rarity || "").toLowerCase() === "common") {
      count += 1;
    } else {
      break;
    }
  }
  return count;
}

/**
 * CSPRNG Item Weighted Selection Helper
 */
function rollItem(items) {
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  const randomBuffer = new Uint32Array(1);
  crypto.getRandomValues(randomBuffer);

  let randomVal = (randomBuffer[0] / 4294967296) * totalWeight;

  for (const item of items) {
    if (randomVal < item.weight) return item;
    randomVal -= item.weight;
  }
  return items[0];
}

/**
 * Standard Response Builder
 */
function createJsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*"
    }
  });
}
