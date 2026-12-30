export const APP_NAV_ITEMS = [
  { id: 'UNBOX', param: 'unbox', label: 'Unbox', title: 'Unbox Figurine — Celestial Snacks' },
  { id: 'VAULT', param: 'vault', label: 'Vault', title: 'Collector Vault — Celestial Snacks' },
  { id: 'HISTORY', param: 'history', label: 'History', title: 'Redemption History — Celestial Snacks' }
];

const TAB_TO_PARAM = {
  UNBOX: 'unbox',
  VAULT: 'vault',
  HISTORY: 'history'
};

const PARAM_TO_TAB = {
  unbox: 'UNBOX',
  vault: 'VAULT',
  history: 'HISTORY'
};

const TAB_TO_TITLE = {
  UNBOX: 'Unbox Figurine — Celestial Snacks',
  VAULT: 'Collector Vault — Celestial Snacks',
  HISTORY: 'Redemption History — Celestial Snacks'
};

/**
 * Converts an ActiveTab ID to its URL query param value.
 */
export function getTabQueryValue(tab) {
  return TAB_TO_PARAM[tab] || 'unbox';
}

/**
 * Returns the page document title for a given ActiveTab.
 */
export function getTabPageTitle(tab) {
  return TAB_TO_TITLE[tab] || TAB_TO_TITLE.UNBOX;
}

/**
 * Parses ?tab= from a URL search string into a valid ActiveTab, defaulting to 'UNBOX'.
 */
export function parseTabFromSearch(search = '') {
  const params = new URLSearchParams(search || '');
  const raw = params.get('tab')?.trim().toLowerCase() || '';
  return PARAM_TO_TAB[raw] || 'UNBOX';
}

/**
 * Builds an /app URL with ?tab=... and optional legacy ?u=<token>.
 */
export function buildAppUrl(tab = 'UNBOX', legacyToken = null) {
  const params = new URLSearchParams();
  params.set('tab', getTabQueryValue(tab));
  if (typeof legacyToken === 'string' && legacyToken.trim()) {
    params.set('u', legacyToken.trim());
  }
  return `/app?${params.toString()}`;
}

/**
 * Updates only the `tab` query param inside an existing search string, preserving other params (e.g. `u`).
 */
export function updateSearchWithTab(search = '', tab = 'UNBOX') {
  const params = new URLSearchParams(search || '');
  params.set('tab', getTabQueryValue(tab));
  return `?${params.toString()}`;
}

/**
 * Returns true when an anchor click should be handled client-side (normal unmodified left click).
 */
export function isPlainLeftClick(event) {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
