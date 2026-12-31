import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../worker/catalog.json' with { type: 'json' };
import {
  EXTREME_BASE_SCORE,
  EXTREME_BONUS_TIME_LIMIT_SEC,
  EXTREME_MAX_SCORE,
  EXTREME_MIN_BASE_SCORE,
  EXTREME_PAIR_COUNT,
  EXTREME_TIME_BONUS_PER_SEC,
  EXTREME_WRONG_MATCH_PENALTY,
  buildBoards,
  computeExtremeScore
} from '../src/lib/cosmic-match.js';

test('buildBoards creates two equal-sized boards with zero same-board duplicates and identical item sets', () => {
  const { boardA, boardB } = buildBoards(catalog.items, null, EXTREME_PAIR_COUNT);
  assert.equal(boardA.length, EXTREME_PAIR_COUNT);
  assert.equal(boardB.length, EXTREME_PAIR_COUNT);

  const idsA = boardA.map((c) => c.item.id);
  const idsB = boardB.map((c) => c.item.id);
  assert.equal(
    new Set(idsA).size,
    EXTREME_PAIR_COUNT,
    `Board A must contain ${EXTREME_PAIR_COUNT} unique items`
  );
  assert.equal(
    new Set(idsB).size,
    EXTREME_PAIR_COUNT,
    `Board B must contain ${EXTREME_PAIR_COUNT} unique items`
  );

  assert.deepEqual(
    [...idsA].sort(),
    [...idsB].sort(),
    'Both boards must share the exact same item set'
  );
  assert.ok(boardA.every((c) => c.board === 'A' && !c.flipped && !c.matched));
  assert.ok(boardB.every((c) => c.board === 'B' && !c.flipped && !c.matched));
});

test('buildBoards includes equippedAvatar on both boards when provided', () => {
  const equipped = catalog.items[5];
  const { boardA, boardB } = buildBoards(catalog.items, equipped, EXTREME_PAIR_COUNT);
  assert.ok(boardA.some((c) => c.item.id === equipped.id));
  assert.ok(boardB.some((c) => c.item.id === equipped.id));
});

test('computeExtremeScore stays within server maxScore and enforces base floor', () => {
  const perfect = computeExtremeScore(0, 0);
  const maxTimeBonus = EXTREME_BONUS_TIME_LIMIT_SEC * EXTREME_TIME_BONUS_PER_SEC;
  assert.equal(perfect.baseScore, EXTREME_BASE_SCORE);
  assert.equal(perfect.timeBonus, maxTimeBonus);
  assert.equal(perfect.totalScore, EXTREME_BASE_SCORE + maxTimeBonus);
  assert.ok(perfect.totalScore <= EXTREME_MAX_SCORE);

  const heavilyPenalized = computeExtremeScore(100, EXTREME_BONUS_TIME_LIMIT_SEC * 2);
  assert.equal(heavilyPenalized.baseScore, EXTREME_MIN_BASE_SCORE);
  assert.equal(heavilyPenalized.timeBonus, 0);
  assert.equal(heavilyPenalized.totalScore, EXTREME_MIN_BASE_SCORE);

  const elapsed = 25;
  const expectedRemaining = EXTREME_BONUS_TIME_LIMIT_SEC - elapsed;
  const midRun = computeExtremeScore(4, elapsed);
  assert.equal(midRun.penalty, 4 * EXTREME_WRONG_MATCH_PENALTY);
  assert.equal(midRun.baseScore, EXTREME_BASE_SCORE - 4 * EXTREME_WRONG_MATCH_PENALTY);
  assert.equal(midRun.remainingSec, expectedRemaining);
  assert.equal(midRun.timeBonus, expectedRemaining * EXTREME_TIME_BONUS_PER_SEC);
  assert.equal(midRun.totalScore, midRun.baseScore + midRun.timeBonus);
});
