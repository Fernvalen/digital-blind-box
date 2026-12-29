# Digital Blind Box

A web-based digital blind box application (**Celestial Snack-Animals Series 1**) powered by **Cloudflare Workers**, **Cloudflare D1**, **Firebase Authentication**, and static assets. Users sign in with Google, Email, Guest, or a legacy `?u=<access_token>` link to open blind boxes with one-time claim codes or claim a daily free pull, triggering a weighted CSPRNG roll with a 10-pull pity guarantee.

## Project Structure

```text
.
├── public/                 # Static frontend & reveal media assets
│   ├── assets/s1/          # Series 1 collectible posters (.webp) and animations (.mp4)
│   ├── js/                 # Modularized frontend ES modules (state, unbox, vault, history, auth-ui, media, code-input, telemetry)
│   ├── app.js              # Frontend entry point
│   ├── auth.js             # Firebase Auth client integration & authFetch
│   ├── favicon.svg         # Site icon
│   ├── index.html          # Landing view & main collector app
│   ├── landing.css         # Landing view styling
│   ├── styles.css          # Main app & theme styling
│   └── _headers            # Cloudflare asset response headers
├── scripts/
│   ├── print-urls.mjs      # CLI helper to print user access URLs & claim codes from D1
│   ├── process_masters.py  # Asset pipeline helper for master PNG extraction (rembg)
│   └── process_webps.py    # Asset pipeline helper for WebP thumbnail generation
├── src/
│   ├── auth.js             # Server-side Firebase JWT verification & D1 user/legacy linking
│   ├── catalog.json        # Collectible series catalog (36 items) & rarity weights
│   ├── game.js             # Pure game rules (pity calculation, pool selection, CSPRNG roll, timezone day helpers)
│   └── worker.js           # Cloudflare Worker API & static asset handler
├── tests/                  # Node.js unit & catalog integrity tests (`npm test`)
├── requirements.txt        # Python dependencies for asset pipeline scripts
├── schema.sql              # D1 database schema (users, claim_codes, pulls, daily_free_claims)
├── seed_users.sql          # Sample users and one-time claim codes for local testing
├── wrangler.toml           # Cloudflare Workers & D1 binding configuration
└── package.json            # Scripts and dependencies
```

## Prerequisites

- **Node.js** (v18+) and **npm**
- **Cloudflare Wrangler** (included as a devDependency via `wrangler`)

## Getting Started (Local Development)

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Initialize the local D1 database, seed test data, and start the dev server:**
   ```bash
   npm run dev:fresh
   ```

   This runs `db:init` (`schema.sql`), `db:seed:users` (`seed_users.sql`), and `wrangler dev`.

### Available npm Scripts

| Script | Description |
| :--- | :--- |
| `npm test` | Run unit & catalog integrity tests (`node --test`) |
| `npm run dev` | Start local Wrangler dev server |
| `npm run dev:fresh` | Initialize DB, seed test users/codes, and start dev server |
| `npm run db:init` | Apply `schema.sql` to local D1 (`blindbox-db`) |
| `npm run db:seed:users` | Seed sample users and claim codes from `seed_users.sql` |
| `npm run db:reset` | Drop all tables, re-run `db:init`, and re-seed `seed_users.sql` |
| `npm run db:urls` | Print local user access URLs and claim code statuses |
| `npm run db:urls:remote` | Print remote D1 user access URLs and claim code statuses |
| `npm run deploy` | Deploy Worker and assets to Cloudflare (`wrangler deploy`) |

`scripts/print-urls.mjs` also accepts `--unclaimed`, `--json`, `--csv`, and `--base-url=<url>` (or `BASE_URL` env var).

## Local Testing

`seed_users.sql` creates 3 test users with unique URL access tokens and 3 one-time claim codes each:

| User ID | Access Token (`?u=`) | Claim Codes |
| :--- | :--- | :--- |
| `usr_001` | `tok_alice_9f8a3b2c` | `BOX-ALIC-5B8C66`, `BOX-ALIC-9F2A14`, `BOX-ALIC-3D7E01` |
| `usr_002` | `tok_bob_1d4e7f8a` | `BOX-BOB1-4A1C88`, `BOX-BOB1-7E3B29`, `BOX-BOB1-C09D52` |
| `usr_003` | `tok_charlie_5c2b9e1d` | `BOX-CHAR-6F4E10`, `BOX-CHAR-2B8A77`, `BOX-CHAR-D15C93` |

Example local URL:
```text
http://localhost:8787/?u=tok_alice_9f8a3b2c
```

## API Endpoints

- `GET /api/bootstrap` — Returns series metadata (`seriesId`, `seriesName`, `pityThreshold`), full `catalog` from `src/catalog.json`, `dailyFreePull` status, and—when authenticated via Firebase Bearer JWT or a valid `?u=` token—the `user` record, `pulls` history, and current `pityCount`.
- `POST /api/pull` — Validates a claim code (`{ "code": "BOX-ALIC-5B8C66" }`) for the authenticated user (Firebase JWT or matching `?u=` token), rolls an item from `src/catalog.json` (guaranteeing a `rare` or `secret` pull after 9 consecutive `common` pulls), atomically marks the code as claimed, and records the pull in D1.
- `POST /api/pull/daily-free` — Grants 1 free pull per user-timezone day (resetting at local midnight) for registered (non-anonymous) Firebase users.
- `POST /api/auth/link-legacy` — Links or merges a legacy `?u=` account into the authenticated Firebase user.
- `POST /api/client-error` — Logs sanitized client-side media error telemetry and returns `204 No Content`.
- `GET` / `HEAD` `*` — Serves static files from `public/` via `env.ASSETS`.

## Deployment

Before deploying to production, apply `schema.sql` to your remote D1 database:

```bash
npx wrangler d1 execute blindbox-db --remote --file=./schema.sql
npm run deploy
```
