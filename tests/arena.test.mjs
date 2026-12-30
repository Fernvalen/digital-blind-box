import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOBAL_DAILY_XP_CAP,
  DAILY_FIRST_WIN_BONUS,
  MODE_CAPS,
  isDailyArenaRewardsEnabled,
  isEquippedCompanionEnabled,
  validateArenaSubmission,
  computeBaseXpForScore,
  calculatePointsAward,
  isAvatarUnlocked
} from '../worker/arena.js';

test('validateArenaSubmission accepts valid cosmic_match solo payload', () => {
  const result = validateArenaSubmission({
    gameId: 'cosmic_match',
    mode: 'solo',
    score: 1240,
    avatarItemId: 'zodiac_01_aries_common'
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    gameId: 'cosmic_match',
    mode: 'solo',
    score: 1240,
    avatarItemId: 'zodiac_01_aries_common'
  });
});

test('validateArenaSubmission rejects unknown, inactive, and out-of-range payloads', () => {
  assert.equal(validateArenaSubmission(null).ok, false);
  assert.equal(validateArenaSubmission({ gameId: 'unknown', score: 100 }).ok, false);
  assert.equal(validateArenaSubmission({ gameId: 'snack_drop', score: 100 }).ok, false);
  assert.equal(validateArenaSubmission({ gameId: 'cosmic_match', mode: 'ranked_1v1', score: 100 }).ok, false);
  assert.equal(validateArenaSubmission({ gameId: 'cosmic_match', score: -10 }).ok, false);
  assert.equal(validateArenaSubmission({ gameId: 'cosmic_match', score: 99999 }).ok, false);
  assert.equal(validateArenaSubmission({ gameId: 'cosmic_match', score: 12.5 }).ok, false);
});

test('calculatePointsAward applies daily first-win bonus once per day', () => {
  const first = calculatePointsAward({
    gameId: 'cosmic_match',
    mode: 'solo',
    score: 1000,
    modeEarnedToday: 0,
    globalEarnedToday: 0,
    claimedDailyBonus: false
  });
  assert.equal(first.baseAwarded, computeBaseXpForScore('cosmic_match', 1000));
  assert.equal(first.bonusAwarded, DAILY_FIRST_WIN_BONUS);
  assert.equal(first.totalAwarded, first.baseAwarded + DAILY_FIRST_WIN_BONUS);

  const second = calculatePointsAward({
    gameId: 'cosmic_match',
    mode: 'solo',
    score: 1000,
    modeEarnedToday: first.baseAwarded,
    globalEarnedToday: first.totalAwarded,
    claimedDailyBonus: true
  });
  assert.equal(second.bonusAwarded, 0);
  assert.equal(second.totalAwarded, second.baseAwarded);
});

test('calculatePointsAward enforces mode cap and global daily cap', () => {
  const nearModeCap = calculatePointsAward({
    gameId: 'cosmic_match',
    mode: 'solo',
    score: 1500,
    modeEarnedToday: MODE_CAPS.solo.dailyCap - 50,
    globalEarnedToday: MODE_CAPS.solo.dailyCap - 50,
    claimedDailyBonus: true
  });
  assert.equal(nearModeCap.baseAwarded, 50);
  assert.equal(nearModeCap.cappedByMode, true);

  const nearGlobalCap = calculatePointsAward({
    gameId: 'cosmic_match',
    mode: 'solo',
    score: 1500,
    modeEarnedToday: 0,
    globalEarnedToday: GLOBAL_DAILY_XP_CAP - 100,
    claimedDailyBonus: false
  });
  assert.equal(nearGlobalCap.totalAwarded, 100);
  assert.equal(nearGlobalCap.cappedByGlobal, true);
});

test('isAvatarUnlocked checks Set and Array memberships safely', () => {
  assert.equal(isAvatarUnlocked('a', new Set(['a', 'b'])), true);
  assert.equal(isAvatarUnlocked('c', new Set(['a', 'b'])), false);
  assert.equal(isAvatarUnlocked('b', ['a', 'b']), true);
  assert.equal(isAvatarUnlocked('', ['a', 'b']), false);
  assert.equal(isAvatarUnlocked('a', null), false);
});

test('isDailyArenaRewardsEnabled parses truthy values and fails closed', () => {
  assert.equal(isDailyArenaRewardsEnabled({ FEATURE_DAILY_ARENA_REWARDS: 'true' }), true);
  assert.equal(isDailyArenaRewardsEnabled({ FEATURE_DAILY_ARENA_REWARDS: 'TRUE' }), true);
  assert.equal(isDailyArenaRewardsEnabled({ FEATURE_DAILY_ARENA_REWARDS: '1' }), true);
  assert.equal(isDailyArenaRewardsEnabled({ FEATURE_DAILY_ARENA_REWARDS: 'yes' }), true);
  assert.equal(isDailyArenaRewardsEnabled({ FEATURE_DAILY_ARENA_REWARDS: 'on' }), true);
  assert.equal(isDailyArenaRewardsEnabled({ FEATURE_DAILY_ARENA_REWARDS: 'false' }), false);
  assert.equal(isDailyArenaRewardsEnabled({ FEATURE_DAILY_ARENA_REWARDS: '0' }), false);
  assert.equal(isDailyArenaRewardsEnabled({ FEATURE_DAILY_ARENA_REWARDS: '' }), false);
  assert.equal(isDailyArenaRewardsEnabled({}), false);
  assert.equal(isDailyArenaRewardsEnabled(undefined), false);
});

test('isEquippedCompanionEnabled parses truthy values and fails closed', () => {
  assert.equal(isEquippedCompanionEnabled({ FEATURE_EQUIPPED_COMPANION: 'true' }), true);
  assert.equal(isEquippedCompanionEnabled({ FEATURE_EQUIPPED_COMPANION: 'TRUE' }), true);
  assert.equal(isEquippedCompanionEnabled({ FEATURE_EQUIPPED_COMPANION: '1' }), true);
  assert.equal(isEquippedCompanionEnabled({ FEATURE_EQUIPPED_COMPANION: 'yes' }), true);
  assert.equal(isEquippedCompanionEnabled({ FEATURE_EQUIPPED_COMPANION: 'on' }), true);
  assert.equal(isEquippedCompanionEnabled({ FEATURE_EQUIPPED_COMPANION: 'false' }), false);
  assert.equal(isEquippedCompanionEnabled({ FEATURE_EQUIPPED_COMPANION: '0' }), false);
  assert.equal(isEquippedCompanionEnabled({ FEATURE_EQUIPPED_COMPANION: '' }), false);
  assert.equal(isEquippedCompanionEnabled({}), false);
  assert.equal(isEquippedCompanionEnabled(undefined), false);
});

test('calculatePointsAward returns zero when daily rewards feature flag is disabled', () => {
  const paused = calculatePointsAward({
    gameId: 'cosmic_match',
    mode: 'solo',
    score: 1500,
    modeEarnedToday: 0,
    globalEarnedToday: 0,
    claimedDailyBonus: false,
    rewardsEnabled: false
  });
  assert.equal(paused.baseAwarded, 0);
  assert.equal(paused.bonusAwarded, 0);
  assert.equal(paused.totalAwarded, 0);
  assert.equal(paused.cappedByMode, false);
  assert.equal(paused.cappedByGlobal, false);
});

test('computeBaseXpForScore scales cosmic_match scores with 2000 -> 300 XP cap', () => {
  assert.equal(computeBaseXpForScore('cosmic_match', 100), 110);
  assert.equal(computeBaseXpForScore('cosmic_match', 1240), 224);
  assert.equal(computeBaseXpForScore('cosmic_match', 1835), 284);
  assert.equal(computeBaseXpForScore('cosmic_match', 2000), 300);
  assert.equal(computeBaseXpForScore('cosmic_match', 2100), 300);
  assert.equal(computeBaseXpForScore('cosmic_match', 3000), 300);
});
