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

test('buildBoards creates two 12-tile boards with zero same-board duplicates and identical item sets', () => {
  const { boardA, boardB } = buildBoards(catalog.items, null, EXTREME_PAIR_COUNT);
  assert.equal(boardA.length, 12);
  assert.equal(boardB.length, 12);

  const idsA = boardA.map((c) => c.item.id);
  const idsB = boardB.map((c) => c.item.id);
  assert.equal(new Set(idsA).size, 12, 'Board A must contain 12 unique items');
  assert.equal(new Set(idsB).size, 12, 'Board B must contain 12 unique items');

  assert.deepEqual([...idsA].sort(), [...idsB].sort(), 'Both boards must share the exact same 12 items');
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
  assert.equal(perfect.baseScore, EXTREME_BASE_SCORE);
  assert.equal(perfect.timeBonus, EXTREME_BONUS_TIME_LIMIT_SEC * EXTREME_TIME_BONUS_PER_SEC);
  assert.equal(perfect.totalScore, 4500);
  assert.ok(perfect.totalScore <= EXTREME_MAX_SCORE);

  const heavilyPenalized = computeExtremeScore(100, 120);
  assert.equal(heavilyPenalized.baseScore, EXTREME_MIN_BASE_SCORE);
  assert.equal(heavilyPenalized.timeBonus, 0);
  assert.equal(heavilyPenalized.totalScore, EXTREME_MIN_BASE_SCORE);

  const midRun = computeExtremeScore(4, 25);
  assert.equal(midRun.penalty, 4 * EXTREME_WRONG_MATCH_PENALTY);
  assert.equal(midRun.baseScore, EXTREME_BASE_SCORE - 4 * EXTREME_WRONG_MATCH_PENALTY);
  assert.equal(midRun.remainingSec, 50);
  assert.equal(midRun.timeBonus, 50 * EXTREME_TIME_BONUS_PER_SEC);
  assert.equal(midRun.totalScore, midRun.baseScore + midRun.timeBonus);
});
