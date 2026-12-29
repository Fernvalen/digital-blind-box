import { getCurrentFirebaseUser } from './auth';
import type { CatalogItem } from './types';

export const ACTIVE_AVATAR_STORAGE_KEY = 'cs_active_avatar';
export const GUEST_AVATAR_STORAGE_KEY = 'cs_guest_arena_avatar';

export function buildArenaUrl(avatarId?: string | null, legacyToken?: string | null): string {
  const params = new URLSearchParams();
  if (avatarId && avatarId.trim()) {
    params.set('avatar', avatarId.trim());
  }
  if (!getCurrentFirebaseUser() && legacyToken && legacyToken.trim()) {
    params.set('u', legacyToken.trim());
  }
  const query = params.toString();
  return `/arena${query ? `?${query}` : ''}`;
}

export function getStoredActiveAvatar(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_AVATAR_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function setStoredActiveAvatar(itemId: string): void {
  if (typeof window === 'undefined' || !itemId) return;
  try {
    localStorage.setItem(ACTIVE_AVATAR_STORAGE_KEY, itemId);
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Selects one of the common figurines randomly for guest sessions and keeps it
 * stable in sessionStorage for the current tab visit.
 */
export function getOrPickGuestCommonAvatar(catalog: CatalogItem[]): CatalogItem | null {
  const commons = catalog.filter((item) => item.rarity === 'common');
  if (commons.length === 0) return null;

  if (typeof window !== 'undefined') {
    try {
      const savedId = sessionStorage.getItem(GUEST_AVATAR_STORAGE_KEY);
      if (savedId) {
        const match = commons.find((item) => item.id === savedId);
        if (match) return match;
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  const picked = commons[Math.floor(Math.random() * commons.length)];
  if (typeof window !== 'undefined' && picked) {
    try {
      sessionStorage.setItem(GUEST_AVATAR_STORAGE_KEY, picked.id);
    } catch {
      // Ignore storage restrictions
    }
  }
  return picked;
}
