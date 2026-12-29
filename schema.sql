-- 1. Users Table (Identity & Access)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  firebase_uid TEXT UNIQUE,
  access_token TEXT UNIQUE,
  email TEXT,
  display_name TEXT,
  avatar_url TEXT,
  account_type TEXT DEFAULT 'guest',
  is_anonymous INTEGER NOT NULL DEFAULT 0,
  timezone TEXT,
  timezone_updated_at_utc TEXT,
  star_points INTEGER NOT NULL DEFAULT 0,
  default_avatar_id TEXT,
  created_at_utc TEXT NOT NULL,
  updated_at_utc TEXT
);

CREATE INDEX IF NOT EXISTS idx_users_firebase_uid ON users(firebase_uid);

-- 2. Claim Codes Table (One-Time Redemption Codes)
CREATE TABLE IF NOT EXISTS claim_codes (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  is_claimed INTEGER DEFAULT 0,
  claimed_at_utc TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_claim_codes_user ON claim_codes(user_id);

-- 3. Pulls Ledger Table (Opened Items History)
CREATE TABLE IF NOT EXISTS pulls (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  claim_code TEXT NOT NULL DEFAULT '',
  catalog_item_id TEXT NOT NULL,
  rarity TEXT NOT NULL,
  is_new_unlock INTEGER NOT NULL DEFAULT 0,
  created_at_utc TEXT NOT NULL,
  day_key TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_pulls_user_day ON pulls(user_id, day_key);
CREATE INDEX IF NOT EXISTS idx_pulls_user_created ON pulls(user_id, created_at_utc DESC);

-- 4. Daily Free Pull Claims (1 per registered user per UTC day)
CREATE TABLE IF NOT EXISTS daily_free_claims (
  user_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  pull_id TEXT NOT NULL,
  claimed_at_utc TEXT NOT NULL,
  PRIMARY KEY (user_id, day_key),
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- 5. Arena Scores & Daily Star Points Ledger
CREATE TABLE IF NOT EXISTS arena_scores (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'solo',
  score INTEGER NOT NULL,
  star_points_awarded INTEGER NOT NULL DEFAULT 0,
  is_daily_bonus INTEGER NOT NULL DEFAULT 0,
  avatar_item_id TEXT,
  day_key TEXT NOT NULL,
  created_at_utc TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_arena_scores_user_day ON arena_scores(user_id, day_key);
CREATE INDEX IF NOT EXISTS idx_arena_scores_user_game_day ON arena_scores(user_id, game_id, day_key);