export const state = {
  activeTab: 'UNBOX',
  theme: localStorage.getItem('cs_theme') || 'dark',
  vaultFilter: 'all',
  seriesName: 'Celestial Snack-Animals Series 1',
  pityThreshold: 10,
  pityCount: 0,
  user: null,
  dailyFreePull: null,
  catalog: [],
  catalogById: new Map(),
  pulls: []
};

const urlParams = new URLSearchParams(window.location.search);
let userAccessToken = urlParams.get('u');

export function getUserAccessToken() {
  return userAccessToken;
}

export function setUserAccessToken(token) {
  userAccessToken = token;
}

export function setCatalog(items) {
  state.catalog = Array.isArray(items) ? items : [];
  state.catalogById = new Map(state.catalog.map((item) => [item.id, item]));
}

export function getCatalogItem(id) {
  return state.catalogById.get(id) || null;
}
