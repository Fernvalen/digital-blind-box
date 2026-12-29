export type Rarity = 'common' | 'rare' | 'secret' | 'chase';

export type ActiveTab = 'UNBOX' | 'VAULT' | 'HISTORY';

export type VaultFilter = 'all' | 'common' | 'rare' | 'secret' | 'owned';

export type AuthModalMode = 'signin' | 'signup' | 'upgrade';

export type ThemeMode = 'dark' | 'light';

export interface CatalogItem {
  id: string;
  name: string;
  sign?: string;
  rarity: 'common' | 'rare' | 'secret';
  weight: number;
  poster?: string;
  media?: string;
}

export interface PullRecord {
  id: string;
  claim_code: string;
  catalog_item_id: string;
  rarity: string;
  is_new_unlock: number;
  created_at_utc: string;
}

export interface UserRecord {
  id: string;
  firebaseUid?: string | null;
  email?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  accountType?: string;
  isAnonymous: boolean;
  timezone?: string;
}

export interface DailyFreePullStatus {
  eligible: boolean;
  available: boolean;
  claimedToday: boolean;
  nextResetUtc: string | null;
  timeZone: string;
}

export interface BootstrapResponse {
  seriesId: string;
  seriesName: string;
  pityThreshold: number;
  features?: ArenaFeatureFlags;
  user: UserRecord | null;
  dailyFreePull: DailyFreePullStatus | null;
  catalog: CatalogItem[];
  pulls: PullRecord[];
  pityCount: number;
}

export interface ArenaGameInfo {
  id: string;
  name: string;
  status: 'active' | 'coming_soon';
  allowedModes: string[];
  maxScore: number;
  description: string;
}

export interface ArenaDailyXp {
  earned: number;
  cap: number;
  bonusAvailable: boolean;
  bonusAmount: number;
  modeEarned: Record<string, number>;
  modeCap: Record<string, number>;
  nextResetUtc: string | null;
  timeZone: string;
}

export interface ArenaFeatureFlags {
  dailyArenaRewards: boolean;
  equippedCompanion: boolean;
}

export interface ArenaStatusResponse {
  guest: boolean;
  features?: ArenaFeatureFlags;
  starPoints: number;
  defaultAvatarId: string | null;
  unlockedItemIds: string[];
  dailyXp: ArenaDailyXp | null;
  bestScores: Record<string, number>;
  games: ArenaGameInfo[];
}

export interface ArenaSubmitResponse {
  success?: boolean;
  error?: string;
  features?: ArenaFeatureFlags;
  scoreId?: string;
  gameId?: string;
  mode?: string;
  score?: number;
  bestScore?: number;
  pointsAwarded?: number;
  baseAwarded?: number;
  bonusAwarded?: number;
  cappedByMode?: boolean;
  cappedByGlobal?: boolean;
  starPoints?: number;
  dailyXp?: ArenaDailyXp | null;
}
