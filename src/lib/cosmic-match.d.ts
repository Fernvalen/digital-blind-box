import type { CatalogItem } from './types';

export type BoardId = 'A' | 'B';

export interface DeckCard {
  key: string;
  board: BoardId;
  item: CatalogItem;
  flipped: boolean;
  matched: boolean;
}

export interface ScoreBreakdown {
  basePoints: number;
  wrongMatches: number;
  penalty: number;
  baseScore: number;
  timeBonus: number;
  totalScore: number;
  remainingSec: number;
}

export const EXTREME_PAIR_COUNT: number;
export const EXTREME_BASE_SCORE: number;
export const EXTREME_MIN_BASE_SCORE: number;
export const EXTREME_WRONG_MATCH_PENALTY: number;
export const EXTREME_BONUS_TIME_LIMIT_SEC: number;
export const EXTREME_TIME_BONUS_PER_SEC: number;
export const EXTREME_MAX_SCORE: number;

export function shuffle<T>(items: T[], rng?: () => number): T[];
export function buildBoards(
  catalog: CatalogItem[],
  equippedAvatar?: CatalogItem | null,
  pairCount?: number,
  rng?: () => number
): { boardA: DeckCard[]; boardB: DeckCard[] };
export function computeExtremeScore(wrongMatches: number, elapsedSec: number): ScoreBreakdown;
