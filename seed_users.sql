-- Clean up existing seed data (optional, for clean testing)
DELETE FROM pulls;
DELETE FROM claim_codes;
DELETE FROM users;

-- 1. Insert 3 Users with unique URL access tokens
INSERT INTO users (id, access_token, account_type, created_at_utc) VALUES
  ('usr_001', 'tok_alice_9f8a3b2c', 'guest', '2026-12-24T00:00:00Z'),
  ('usr_002', 'tok_bob_1d4e7f8a',   'guest', '2026-12-24T00:00:00Z'),
  ('usr_003', 'tok_charlie_5c2b9e1d', 'guest', '2026-12-24T00:00:00Z');

-- 2. Insert 3 One-Time Claim Codes per user (9 total)
INSERT INTO claim_codes (code, user_id, is_claimed) VALUES
  -- Alice's codes
  ('BOX-USR1-001', 'usr_001', 0),
  ('BOX-USR1-002', 'usr_001', 0),
  ('BOX-USR1-003', 'usr_001', 0),
  
  -- Bob's codes
  ('BOX-USR2-001', 'usr_002', 0),
  ('BOX-USR2-002', 'usr_002', 0),
  ('BOX-USR2-003', 'usr_002', 0),

  -- Charlie's codes
  ('BOX-USR3-001', 'usr_003', 0),
  ('BOX-USR3-002', 'usr_003', 0),
  ('BOX-USR3-003', 'usr_003', 0);