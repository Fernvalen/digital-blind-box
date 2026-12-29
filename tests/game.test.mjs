import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PITY_THRESHOLD,
  TIMEZONE_CHANGE_COOLDOWN_MS,
  normalizeTimeZone,
  getDayInfoForTimezone,
  getUtcDayInfo,
  canUpdateUserTimeZone,
  computePityCount,
  selectPullPool,
  rollItem
} from '../worker/game.js';

test('computePityCount counts consecutive leading common pulls', () => {
  assert.equal(computePityCount([]), 0);
  assert.equal(
    computePityCount([{ rarity: 'common' }, { rarity: 'common' }, { rarity: 'rare' }]),
    2
  );
  assert.equal(
    computePityCount([{ rarity: 'rare' }, { rarity: 'common' }, { rarity: 'common' }]),
    0
  );
  assert.equal(
    computePityCount([{ rarity: 'COMMON' }, { rarity: 'secret' }]),
    1
  );
});

test('selectPullPool returns full pool below pity threshold and high-tier at threshold - 1', () => {
  const items = [
    { id: 'c1', rarity: 'common', weight: 60 },
    { id: 'r1', rarity: 'rare', weight: 30 },
    { id: 's1', rarity: 'secret', weight: 10 }
  ];

  assert.equal(selectPullPool(items, 0, PITY_THRESHOLD).length, 3);
  assert.equal(selectPullPool(items, PITY_THRESHOLD - 2, PITY_THRESHOLD).length, 3);

  const pityPool = selectPullPool(items, PITY_THRESHOLD - 1, PITY_THRESHOLD);
  assert.deepEqual(
    pityPool.map((i) => i.id),
    ['r1', 's1']
  );
});

test('rollItem selects weighted items deterministically with injected RNG', () => {
  const items = [
    { id: 'common', weight: 60 },
    { id: 'rare', weight: 30 },
    { id: 'secret', weight: 10 }
  ];

  // 0 -> randomVal = 0 -> common
  assert.equal(rollItem(items, () => 0).id, 'common');
  // 0.65 * 2^32 -> randomVal = 65 -> rare (60..90)
  assert.equal(rollItem(items, () => Math.floor(0.65 * 4294967296)).id, 'rare');
  // 0.95 * 2^32 -> randomVal = 95 -> secret (90..100)
  assert.equal(rollItem(items, () => Math.floor(0.95 * 4294967296)).id, 'secret');
});

test('getUtcDayInfo returns consistent UTC dayKey and next midnight', () => {
  const sample = new Date('2026-12-28T18:30:00.000Z');
  const info = getUtcDayInfo(sample);
  assert.equal(info.nowUtc, '2026-12-28T18:30:00.000Z');
  assert.equal(info.dayKey, '2026-12-28');
  assert.equal(info.timeZone, 'UTC');
  assert.equal(info.nextResetUtc, '2026-12-29T00:00:00.000Z');
});

test('normalizeTimeZone validates IANA timezones and falls back to UTC', () => {
  assert.equal(normalizeTimeZone('America/New_York'), 'America/New_York');
  assert.equal(normalizeTimeZone('Asia/Tokyo'), 'Asia/Tokyo');
  assert.equal(normalizeTimeZone('Invalid/Zone'), 'UTC');
  assert.equal(normalizeTimeZone(''), 'UTC');
  assert.equal(normalizeTimeZone(null), 'UTC');
});

test('getDayInfoForTimezone computes local dayKey and next local midnight across offsets', () => {
  // 2026-12-29T02:30:00Z is 2026-12-28T21:30:00-05:00 in America/New_York
  const nySample = new Date('2026-12-29T02:30:00.000Z');
  const nyInfo = getDayInfoForTimezone('America/New_York', nySample);
  assert.equal(nyInfo.dayKey, '2026-12-28');
  assert.equal(nyInfo.timeZone, 'America/New_York');
  assert.equal(nyInfo.nextResetUtc, '2026-12-29T05:00:00.000Z');

  // 2026-12-28T18:30:00Z is 2026-12-29T03:30:00+09:00 in Asia/Tokyo
  const tokyoSample = new Date('2026-12-28T18:30:00.000Z');
  const tokyoInfo = getDayInfoForTimezone('Asia/Tokyo', tokyoSample);
  assert.equal(tokyoInfo.dayKey, '2026-12-29');
  assert.equal(tokyoInfo.timeZone, 'Asia/Tokyo');
  assert.equal(tokyoInfo.nextResetUtc, '2026-12-29T15:00:00.000Z');
});

test('getDayInfoForTimezone handles DST spring-forward and fall-back days', () => {
  // 2026-03-08 is US spring-forward day (EST -05:00 -> EDT -04:00 at 02:00 local)
  // Next midnight (2026-03-09 00:00 EDT) is 2026-03-09T04:00:00Z
  const springSample = new Date('2026-03-08T06:00:00.000Z'); // 01:00 EST
  const springInfo = getDayInfoForTimezone('America/New_York', springSample);
  assert.equal(springInfo.dayKey, '2026-03-08');
  assert.equal(springInfo.nextResetUtc, '2026-03-09T04:00:00.000Z');

  // 2026-11-01 is US fall-back day (EDT -04:00 -> EST -05:00 at 02:00 local)
  // Next midnight (2026-11-02 00:00 EST) is 2026-11-02T05:00:00Z
  const fallSample = new Date('2026-11-01T05:00:00.000Z'); // 01:00 EDT
  const fallInfo = getDayInfoForTimezone('America/New_York', fallSample);
  assert.equal(fallInfo.dayKey, '2026-11-01');
  assert.equal(fallInfo.nextResetUtc, '2026-11-02T05:00:00.000Z');
});

test('canUpdateUserTimeZone enforces 24h cooldown between timezone changes', () => {
  const baseTime = new Date('2026-12-28T19:00:00.000Z');
  assert.equal(canUpdateUserTimeZone(null, 'America/New_York', null, baseTime), true);
  assert.equal(canUpdateUserTimeZone('America/New_York', 'America/New_York', baseTime.toISOString(), baseTime), false);

  // Within 24h -> blocked
  const after23h = new Date(baseTime.getTime() + TIMEZONE_CHANGE_COOLDOWN_MS - 1000);
  assert.equal(
    canUpdateUserTimeZone('America/New_York', 'Asia/Tokyo', baseTime.toISOString(), after23h),
    false
  );

  // At or after 24h -> allowed
  const after24h = new Date(baseTime.getTime() + TIMEZONE_CHANGE_COOLDOWN_MS);
  assert.equal(
    canUpdateUserTimeZone('America/New_York', 'Asia/Tokyo', baseTime.toISOString(), after24h),
    true
  );

  // Missing lastUpdatedAtUtc -> allowed once
  assert.equal(canUpdateUserTimeZone('America/New_York', 'Asia/Tokyo', null, baseTime), true);
});
