export const EXTREME_PAIR_COUNT = 9; // Unique pairs per board across 2 boards (3x3 grid each)
export const EXTREME_BASE_SCORE = 2250;
export const EXTREME_MIN_BASE_SCORE = 150;
export const EXTREME_WRONG_MATCH_PENALTY = 75;
export const EXTREME_BONUS_TIME_LIMIT_SEC = 60;
export const EXTREME_TIME_BONUS_PER_SEC = 20;
export const EXTREME_MAX_SCORE = 5000;

export function shuffle(items, rng = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Selects `pairCount` unique catalog items and builds two independently shuffled boards
 * so each item appears exactly once on Board A and once on Board B (no same-board matches).
 */
export function buildBoards(
  catalog,
  equippedAvatar = null,
  pairCount = EXTREME_PAIR_COUNT,
  rng = Math.random
) {
  const withPosters = catalog.filter((item) => Boolean(item?.poster));
  const pool = withPosters.length >= pairCount ? withPosters : catalog;
  const chosen = [];

  if (equippedAvatar && pool.some((item) => item.id === equippedAvatar.id)) {
    chosen.push(equippedAvatar);
  }

  const remaining = shuffle(
    pool.filter((item) => !chosen.some((c) => c.id === item.id)),
    rng
  );
  for (const item of remaining) {
    if (chosen.length >= pairCount) break;
    chosen.push(item);
  }

  const boardA = shuffle(
    chosen.map((item) => ({
      key: `${item.id}_A`,
      board: 'A',
      item,
      flipped: false,
      matched: false
    })),
    rng
  );

  const boardB = shuffle(
    chosen.map((item) => ({
      key: `${item.id}_B`,
      board: 'B',
      item,
      flipped: false,
      matched: false
    })),
    rng
  );

  return { boardA, boardB };
}

/**
 * Computes Extreme-mode score breakdown for matching pairs across 2 boards.
 */
export function computeExtremeScore(wrongMatches, elapsedSec) {
  const safeWrong = Math.max(0, Number(wrongMatches) || 0);
  const safeElapsed = Math.max(0, Number(elapsedSec) || 0);
  const penalty = safeWrong * EXTREME_WRONG_MATCH_PENALTY;
  const baseScore = Math.max(EXTREME_MIN_BASE_SCORE, EXTREME_BASE_SCORE - penalty);
  const remainingSec = Math.max(0, EXTREME_BONUS_TIME_LIMIT_SEC - safeElapsed);
  const timeBonus = remainingSec * EXTREME_TIME_BONUS_PER_SEC;
  const totalScore = Math.min(EXTREME_MAX_SCORE, Math.round(baseScore + timeBonus));
  return {
    basePoints: EXTREME_BASE_SCORE,
    wrongMatches: safeWrong,
    penalty,
    baseScore,
    timeBonus,
    totalScore,
    remainingSec
  };
}
