# Digital Blind Box

A web-based digital blind box application powered by **Cloudflare Workers**, **Cloudflare D1**, and static assets. Users open blind boxes with one-time claim codes (optionally scoped to a unique user access link `?u=<access_token>`), triggering a weighted CSPRNG roll and revealing collectible items with WebP posters and MP4 animations.

## Project Structure

```text
.
├── public/                 # Static frontend & reveal media assets
│   ├── assets/s1/          # Series 1 collectible posters (.webp) and animations (.mp4)
│   ├── app.js              # Frontend logic
│   ├── index.html          # Main entry page
│   ├── styles.css          # Styling
│   └── _headers            # Cloudflare asset response headers
├── src/
│   ├── worker.js           # Cloudflare Worker API & static asset handler
│   └── catalog.json        # Collectible series catalog & rarity weights
├── schema.sql              # D1 database schema (users, claim_codes, pulls)
├── seed_users.sql          # Sample users and one-time claim codes for local testing
├── wrangler.toml           # Cloudflare Workers & D1 binding configuration
├── process_masters.py      # Asset pipeline helper for master files
├── process_webps.py        # Asset pipeline helper for WebP generation
└── package.json            # Scripts and Wrangler devDependency
```

## Prerequisites

- **Node.js** and **npm**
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
| `npm run dev` | Start local Wrangler dev server |
| `npm run dev:fresh` | Initialize DB, seed test users/codes, and start dev server |
| `npm run db:init` | Apply `schema.sql` to local D1 (`blindbox-db`) |
| `npm run db:seed:users` | Seed sample users and claim codes from `seed_users.sql` |
| `npm run db:reset` | Drop all tables, re-run `db:init`, and re-seed `seed_users.sql` |
| `npm run deploy` | Deploy Worker and assets to Cloudflare (`wrangler deploy`) |

## Local Testing

`seed_users.sql` creates 3 test users with unique URL access tokens and 3 one-time claim codes each:

| User ID | Access Token (`?u=`) | Claim Codes |
| :--- | :--- | :--- |
| `usr_001` | `tok_alice_9f8a3b2c` | `BOX-USR1-001`, `BOX-USR1-002`, `BOX-USR1-003` |
| `usr_002` | `tok_bob_1d4e7f8a` | `BOX-USR2-001`, `BOX-USR2-002`, `BOX-USR2-003` |
| `usr_003` | `tok_charlie_5c2b9e1d` | `BOX-USR3-001`, `BOX-USR3-002`, `BOX-USR3-003` |

Example local URL:
```text
http://localhost:8787/?u=tok_alice_9f8a3b2c
```

## API Endpoints

- `GET` / `HEAD` `*` — Serves static files from `public/` via `env.ASSETS`.
- `POST /api/pull?u=<access_token>` — Validates a claim code (`{ "code": "BOX-USR1-001" }`), checks optional user token ownership, rolls an item from `src/catalog.json`, atomically marks the code as claimed, and records the pull in D1.
- `POST /api/client-error` — Logs client-side error telemetry and returns `204 No Content`.

## Deployment

Before deploying to production, apply `schema.sql` to your remote D1 database:

```bash
npx wrangler d1 execute blindbox-db --remote --file=./schema.sql
npm run deploy
```
