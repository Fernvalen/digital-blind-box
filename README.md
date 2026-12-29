# Digital Blind Box

A web-based digital blind box application (**Celestial Snack-Animals Series 1**) built with **Astro**, **React**, **Tailwind CSS v4 (TypeScript)**, **Cloudflare Workers**, **Cloudflare D1**, and **Firebase Authentication**. Users land on `/` and enter the collector app on `/app` to sign in with Google, Email, Guest, or a legacy `?u=<access_token>` link—opening blind boxes with one-time claim codes or claiming a daily free pull with a weighted CSPRNG roll and 10-pull pity guarantee.

## Project Structure

```text
.
├── public/                 # Pure static assets copied verbatim to dist/
│   ├── assets/s1/          # Series 1 collectible posters (.webp) and animations (.mp4)
│   ├── favicon.svg         # Site icon
│   └── _headers            # Cloudflare asset response headers
├── src/                    # Astro + React + Tailwind CSS v4 (TypeScript) frontend
│   ├── components/
│   │   ├── app/            # CollectorContext, BlindBoxApp, Sidebar, Topbar, BottomNav
│   │   ├── history/        # HistoryView
│   │   ├── landing/        # Static Astro landing components (LandingTopbar, ShowcaseGrid, FeatureStrip)
│   │   ├── modals/         # AuthModal, RatesModal
│   │   ├── unbox/          # UnboxView (claim form, daily bonus, suspense box, reveal stage)
│   │   └── vault/          # VaultView, VaultViewerModal
│   ├── layouts/
│   │   └── BaseLayout.astro # Global CSS, <ClientRouter />, and theme persistence
│   ├── lib/
│   │   ├── auth.ts         # Firebase Auth SDK integration & authFetch
│   │   ├── code-input.js   # Claim code formatter (shared with Node.js unit tests)
│   │   ├── code-input.d.ts # TypeScript declarations for code-input.js
│   │   ├── telemetry.ts    # Client-side media error telemetry
│   │   └── types.ts        # Shared TypeScript interfaces
│   ├── pages/
│   │   ├── index.astro     # Static Astro landing page (/)
│   │   └── app.astro       # Collector app route (/app) mounting React island
│   └── styles/
│       └── global.css      # Tailwind v4, theme tokens, keyframes, and transitions
├── worker/
│   ├── auth.js             # Server-side Firebase JWT verification & D1 user/legacy linking
│   ├── catalog.json        # Collectible series catalog (36 items) & rarity weights
│   ├── game.js             # Pure game rules (pity calculation, pool selection, CSPRNG roll, timezone day helpers)
│   └── worker.js           # Cloudflare Worker API & static asset handler (serves dist/)
├── scripts/
│   ├── print-urls.mjs      # CLI helper to print user access URLs & claim codes from D1
│   ├── process_masters.py  # Asset pipeline helper for master PNG extraction (rembg)
│   └── process_webps.py    # Asset pipeline helper for WebP thumbnail generation
├── tests/                  # Node.js unit & catalog integrity tests (`npm test`)
├── astro.config.mjs        # Astro static output, React, Tailwind Vite plugin, and /api dev proxy
├── tsconfig.json           # TypeScript strict configuration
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

   This runs `db:init` (`schema.sql`), `db:seed:users` (`seed_users.sql`), builds Astro (`dist/`), and starts `wrangler dev`.

   For frontend HMR while developing UI, run `npm run dev:ui` alongside `wrangler dev` (requests to `/api/*` are proxied to `http://localhost:8787`).

### Available npm Scripts

| Script | Description |
| :--- | :--- |
| `npm test` | Run unit & catalog integrity tests (`node --test`) |
| `npm run typecheck` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm run build` | Build static Astro site into `dist/` |
| `npm run dev:ui` | Start Astro dev server with HMR (`/api` proxied to `:8787`) |
| `npm run dev` | Build Astro into `dist/` and start local Wrangler dev server |
| `npm run dev:fresh` | Initialize DB, seed test users/codes, build, and start dev server |
| `npm run db:init` | Apply `schema.sql` to local D1 (`blindbox-db`) |
| `npm run db:seed:users` | Seed sample users and claim codes from `seed_users.sql` |
| `npm run db:reset` | Drop all tables, re-run `db:init`, and re-seed `seed_users.sql` |
| `npm run db:urls` | Print local user access URLs and claim code statuses |
| `npm run db:urls:remote` | Print remote D1 user access URLs and claim code statuses |
| `npm run deploy` | Build Astro into `dist/` and deploy Worker + assets to Cloudflare |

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

- `GET /api/bootstrap` — Returns series metadata (`seriesId`, `seriesName`, `pityThreshold`), full `catalog` from `worker/catalog.json`, `dailyFreePull` status, and—when authenticated via Firebase Bearer JWT or a valid `?u=` token—the `user` record, `pulls` history, and current `pityCount`.
- `POST /api/pull` — Validates a claim code (`{ "code": "BOX-ALIC-5B8C66" }`) for the authenticated user (Firebase JWT or matching `?u=` token), rolls an item from `worker/catalog.json` (guaranteeing a `rare` or `secret` pull after 9 consecutive `common` pulls), atomically marks the code as claimed, and records the pull in D1.
- `POST /api/pull/daily-free` — Grants 1 free pull per user-timezone day (resetting at local midnight) for registered (non-anonymous) Firebase users.
- `POST /api/auth/link-legacy` — Links or merges a legacy `?u=` account into the authenticated Firebase user.
- `POST /api/client-error` — Logs sanitized client-side media error telemetry and returns `204 No Content`.
- `GET` / `HEAD` `*` — Serves static files from `dist/` via `env.ASSETS`.

## Deployment

Before deploying to production, apply `schema.sql` to your remote D1 database:

```bash
npx wrangler d1 execute blindbox-db --remote --file=./schema.sql
npm run deploy
```
