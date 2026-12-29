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
  user: UserRecord | null;
  dailyFreePull: DailyFreePullStatus | null;
  catalog: CatalogItem[];
  pulls: PullRecord[];
  pityCount: number;
}
