import type { MouseEvent } from 'react';
import type { ActiveTab } from './types';

export interface AppNavItem {
  id: ActiveTab;
  param: 'unbox' | 'vault' | 'history';
  label: string;
  title: string;
}

export const APP_NAV_ITEMS: AppNavItem[];
export function getTabQueryValue(tab: ActiveTab): 'unbox' | 'vault' | 'history';
export function getTabPageTitle(tab: ActiveTab): string;
export function parseTabFromSearch(search?: string): ActiveTab;
export function buildAppUrl(tab?: ActiveTab, legacyToken?: string | null): string;
export function updateSearchWithTab(search?: string, tab?: ActiveTab): string;
export function isPlainLeftClick(event: Pick<MouseEvent<HTMLElement>, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>): boolean;
