export const GLOBAL_DAILY_XP_CAP = 3000;
export const DAILY_FIRST_WIN_BONUS = 500;

export const MODE_CAPS = {
  solo: {
    id: 'solo',
    label: 'Solo Arena',
    dailyCap: 1000
  },
  ranked_1v1: {
    id: 'ranked_1v1',
    label: '1v1 Ranked',
    dailyCap: 2500,
    maxMatchesPerOpponentPerDay: 2
  },
  party: {
    id: 'party',
    label: 'Private / Party Room',
    dailyCap: 1000,
    minUniquePlayers: 3
  },
  bot: {
    id: 'bot',
    label: 'Bot-Filled Match',
    dailyCap: 1000,
    xpMultiplier: 0.5
  }
};

export const ARENA_GAMES = {
  cosmic_match: {
    id: 'cosmic_match',
    name: 'Cosmic Match',
    status: 'active',
    allowedModes: ['solo'],
    maxScore: 5000,
    description: 'Flip and pair Celestial Snack-Animal figurines in as few moves as possible.'
  },
  snack_drop: {
    id: 'snack_drop',
    name: 'Snack Drop',
    status: 'coming_soon',
    allowedModes: ['solo'],
    maxScore: 5000,
    description: 'Catch falling celestial treats and dodge meteors with your equipped companion.'
  },
  scale_balance: {
    id: 'scale_balance',
    name: 'Scale Balance',
    status: 'coming_soon',
    allowedModes: ['solo'],
    maxScore: 5000,
    description: 'Stack zodiac snacks onto a cosmic Libra scale without tipping over.'
  }
};

export function listArenaGames() {
  return Object.values(ARENA_GAMES);
}

function parseEnvFlag(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'yes' || raw === 'on';
}

/**
 * Returns true only when FEATURE_DAILY_ARENA_REWARDS is explicitly enabled in env.
 */
export function isDailyArenaRewardsEnabled(env) {
  return parseEnvFlag(env?.FEATURE_DAILY_ARENA_REWARDS);
}

/**
 * Returns true only when FEATURE_EQUIPPED_COMPANION is explicitly enabled in env.
 */
export function isEquippedCompanionEnabled(env) {
  return parseEnvFlag(env?.FEATURE_EQUIPPED_COMPANION);
}

/**
 * Validates a score submission payload from the client.
 */
export function validateArenaSubmission(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'Invalid submission payload' };
  }

  const gameId = typeof payload.gameId === 'string' ? payload.gameId.trim() : '';
  const game = ARENA_GAMES[gameId];
  if (!game) {
    return { ok: false, error: 'Unknown arena game' };
  }
  if (game.status !== 'active') {
    return { ok: false, error: `${game.name} is not available yet` };
  }

  const mode = typeof payload.mode === 'string' && payload.mode.trim()
    ? payload.mode.trim()
    : 'solo';
  if (!MODE_CAPS[mode] || !game.allowedModes.includes(mode)) {
    return { ok: false, error: 'Invalid game mode for this game' };
  }

  const score = Number(payload.score);
  if (!Number.isFinite(score) || !Number.isInteger(score) || score < 0 || score > game.maxScore) {
    return { ok: false, error: `Score must be an integer between 0 and ${game.maxScore}` };
  }

  const avatarItemId =
    typeof payload.avatarItemId === 'string' && payload.avatarItemId.trim()
      ? payload.avatarItemId.trim()
      : null;

  return {
    ok: true,
    value: {
      gameId,
      mode,
      score,
      avatarItemId
    }
  };
}

/**
 * Converts a Cosmic Match / solo score into raw base XP before caps.
 */
export function computeBaseXpForScore(gameId, score) {
  if (gameId === 'cosmic_match') {
    // 100 base completion XP + up to 200 bonus XP scaled by score (max 2000 -> 300 XP per match)
    const scaled = Math.round(score / 10);
    return Math.min(300, Math.max(50, 100 + Math.min(200, scaled)));
  }
  return Math.min(250, Math.max(0, Math.round(score / 20)));
}

/**
 * Calculates server-side capped Star Points / XP award for an arena match.
 */
export function calculatePointsAward({
  gameId,
  mode = 'solo',
  score,
  modeEarnedToday = 0,
  globalEarnedToday = 0,
  claimedDailyBonus = false,
  rewardsEnabled = true
}) {
  const modeConfig = MODE_CAPS[mode] || MODE_CAPS.solo;
  const safeModeEarned = Math.max(0, Number(modeEarnedToday) || 0);
  const safeGlobalEarned = Math.max(0, Number(globalEarnedToday) || 0);

  if (!rewardsEnabled) {
    return {
      baseAwarded: 0,
      bonusAwarded: 0,
      totalAwarded: 0,
      modeCap: modeConfig.dailyCap,
      modeEarnedAfter: safeModeEarned,
      globalCap: GLOBAL_DAILY_XP_CAP,
      globalEarnedAfter: safeGlobalEarned,
      cappedByMode: false,
      cappedByGlobal: false
    };
  }

  const rawBase = computeBaseXpForScore(gameId, score);
  const multiplier = typeof modeConfig.xpMultiplier === 'number' ? modeConfig.xpMultiplier : 1;
  const adjustedBase = Math.round(rawBase * multiplier);

  const remainingModeCap = Math.max(0, modeConfig.dailyCap - safeModeEarned);
  const remainingGlobalCap = Math.max(0, GLOBAL_DAILY_XP_CAP - safeGlobalEarned);

  // Base match XP is constrained by both mode cap and global cap
  const baseAwarded = Math.min(adjustedBase, remainingModeCap, remainingGlobalCap);

  // First completion of the day awards a bonus XP reward (constrained by global daily cap)
  const remainingAfterBase = Math.max(0, remainingGlobalCap - baseAwarded);
  const bonusAwarded =
    !claimedDailyBonus && score > 0
      ? Math.min(DAILY_FIRST_WIN_BONUS, remainingAfterBase)
      : 0;

  const totalAwarded = baseAwarded + bonusAwarded;

  return {
    baseAwarded,
    bonusAwarded,
    totalAwarded,
    modeCap: modeConfig.dailyCap,
    modeEarnedAfter: safeModeEarned + baseAwarded,
    globalCap: GLOBAL_DAILY_XP_CAP,
    globalEarnedAfter: safeGlobalEarned + totalAwarded,
    cappedByMode: adjustedBase > baseAwarded && remainingModeCap <= remainingGlobalCap,
    cappedByGlobal: adjustedBase + (claimedDailyBonus ? 0 : DAILY_FIRST_WIN_BONUS) > totalAwarded && remainingGlobalCap < remainingModeCap
  };
}

/**
 * Checks whether an itemId is unlocked in the user's pull history.
 */
export function isAvatarUnlocked(itemId, ownedItemIds) {
  if (typeof itemId !== 'string' || !itemId.trim()) return false;
  if (!ownedItemIds) return false;
  if (ownedItemIds instanceof Set) return ownedItemIds.has(itemId.trim());
  if (Array.isArray(ownedItemIds)) return ownedItemIds.includes(itemId.trim());
  return false;
}
