import catalog from './catalog.json';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // 1. Handle CORS Preflight (OPTIONS)
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Allow-Methods": "POST, OPTIONS"
        }
      });
    }

    // 2. Serve static assets for GET / HEAD requests
    if (request.method === "GET" || request.method === "HEAD") {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return createJsonResponse({ error: "Static assets not configured" }, 500);
    }

    // 3. Handle background client error telemetry
    if (request.method === "POST" && url.pathname === "/api/client-error") {
      const payload = await request.json().catch(() => null);
      console.warn("Client Error:", payload);
      return new Response(null, {
        status: 204,
        headers: { "Access-Control-Allow-Origin": "*" }
      });
    }

    // 4. Lock to POST /api/pull requests for claims
    if (request.method !== "POST") {
      return createJsonResponse({ error: "Method Not Allowed" }, 405);
    }

    if (url.pathname !== "/api/pull") {
      return createJsonResponse({ error: "Endpoint not found" }, 404);
    }

    try {
      const userAccessToken = url.searchParams.get("u")?.trim() || null;
      const body = await request.json().catch(() => null);

      if (!body || typeof body !== "object") {
        return createJsonResponse({ error: "Invalid request payload" }, 400);
      }

      const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
      if (!code) {
        return createJsonResponse({ error: "Claim code is required" }, 400);
      }

      // 4. Fetch and validate redemption code from `claim_codes`
      const claimCodeRecord = await env.DB.prepare(
        "SELECT * FROM claim_codes WHERE code = ?"
      ).bind(code).first();

      if (!claimCodeRecord) {
        return createJsonResponse({ error: "Invalid claim code" }, 404);
      }

      if (claimCodeRecord.is_claimed === 1) {
        return createJsonResponse({ error: "Code has already been claimed" }, 409);
      }

      // 5. Validate user ownership if access token (`?u=`) was provided in URL
      let targetUserId = claimCodeRecord.user_id;

      if (userAccessToken) {
        const userRecord = await env.DB.prepare(
          "SELECT id FROM users WHERE access_token = ?"
        ).bind(userAccessToken).first();

        if (!userRecord) {
          return createJsonResponse({ error: "Invalid user access token" }, 403);
        }

        // Verify the claim code belongs to the user accessing it via link
        if (claimCodeRecord.user_id !== userRecord.id) {
          return createJsonResponse({ error: "This code is not assigned to your access link" }, 403);
        }

        targetUserId = userRecord.id;
      }

      // 6. Roll item using CSPRNG against catalog weights
      const rolledItem = rollItem(catalog.items);
      const nowUtc = new Date().toISOString();
      const dayKey = nowUtc.split('T')[0];
      const pullId = `pull_${crypto.randomUUID()}`;

      // 7. Atomically claim code (guards against concurrent double-claims)
      const claimUpdate = await env.DB.prepare(
        "UPDATE claim_codes SET is_claimed = 1, claimed_at_utc = ? WHERE code = ? AND is_claimed = 0"
      ).bind(nowUtc, code).run();

      if (!claimUpdate.meta?.changes) {
        return createJsonResponse({ error: "Code has already been claimed" }, 409);
      }

      // 8. Record pull in ledger
      await env.DB.prepare(
        `INSERT INTO pulls (id, user_id, catalog_item_id, rarity, created_at_utc, day_key)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(pullId, targetUserId, rolledItem.id, rolledItem.rarity, nowUtc, dayKey).run();

      // 9. Return successful reveal payload
      return createJsonResponse({
        success: true,
        userId: targetUserId,
        item: rolledItem
      }, 200);

    } catch (err) {
      console.error("Worker Error:", err);
      return createJsonResponse({ error: "Internal Server Error" }, 500);
    }
  }
};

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