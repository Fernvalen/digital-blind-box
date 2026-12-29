import { state } from './state.js';
import { applyRarityGlow, clearMediaElements, mountCollectibleMedia } from './media.js';

const vaultProgressText = document.getElementById('vault-progress-text');
const vaultGrid = document.getElementById('vault-grid');
const filterPills = document.querySelectorAll('.filter-pill[data-filter]');

const vaultViewerModal = document.getElementById('vault-viewer-modal');
const vaultViewerCard = document.getElementById('vault-viewer-card');
const vaultViewerName = document.getElementById('vault-viewer-name');
const vaultViewerRarity = document.getElementById('vault-viewer-rarity');
const vaultViewerCount = document.getElementById('vault-viewer-count');
const vaultViewerMediaWrap = document.getElementById('vault-viewer-media-wrap');
const vaultViewerVideo = document.getElementById('vault-viewer-video');
const vaultViewerImage = document.getElementById('vault-viewer-image');
const vaultViewerClose = document.getElementById('vault-viewer-close');
const vaultViewerFullscreen = document.getElementById('vault-viewer-fullscreen');
const vaultViewerPrev = document.getElementById('vault-viewer-prev');
const vaultViewerNext = document.getElementById('vault-viewer-next');

let unlockedVaultEntries = [];
let activeViewerIndex = -1;
let lastViewerTrigger = null;

export function isVaultViewerOpen() {
  return Boolean(vaultViewerModal && !vaultViewerModal.classList.contains('hidden'));
}

export function initVault() {
  filterPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      state.vaultFilter = pill.dataset.filter;
      filterPills.forEach((p) => p.classList.toggle('active', p === pill));
      renderVault();
    });
  });

  vaultViewerClose.addEventListener('click', closeVaultViewer);
  vaultViewerModal.addEventListener('click', (event) => {
    if (event.target === vaultViewerModal) closeVaultViewer();
  });
  vaultViewerFullscreen.addEventListener('click', toggleViewerFullscreen);
  vaultViewerPrev.addEventListener('click', () => stepVaultViewer(-1));
  vaultViewerNext.addEventListener('click', () => stepVaultViewer(1));

  document.addEventListener('keydown', (event) => {
    if (!isVaultViewerOpen()) return;
    if (event.key === 'Escape') closeVaultViewer();
    else if (event.key === 'ArrowLeft') stepVaultViewer(-1);
    else if (event.key === 'ArrowRight') stepVaultViewer(1);
  });
}

export function renderVault() {
  const counts = new Map();
  for (const pull of state.pulls) {
    counts.set(pull.catalog_item_id, (counts.get(pull.catalog_item_id) || 0) + 1);
  }

  const uniqueOwned = counts.size;
  const totalCatalog = state.catalog.length;
  vaultProgressText.textContent = `${uniqueOwned} of ${totalCatalog} Figurines Unlocked`;

  const filtered = state.catalog.filter((item) => {
    const owned = counts.get(item.id) || 0;
    if (state.vaultFilter === 'owned') return owned > 0;
    if (state.vaultFilter === 'all') return true;
    return item.rarity === state.vaultFilter;
  });

  vaultGrid.replaceChildren();
  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = 'No figurines match this filter yet.';
    vaultGrid.appendChild(empty);
    return;
  }

  unlockedVaultEntries = [];
  for (const item of filtered) {
    const ownedCount = counts.get(item.id) || 0;
    const card = document.createElement('article');
    card.className = `vault-card${ownedCount === 0 ? ' locked' : ''}`;

    const thumb = document.createElement('div');
    thumb.className = 'vault-thumb';
    const img = document.createElement('img');
    img.src = item.poster;
    img.alt = item.name;
    img.loading = 'lazy';
    thumb.appendChild(img);

    if (ownedCount > 0) {
      const badge = document.createElement('span');
      badge.className = ownedCount > 1 ? 'vault-count is-multiple' : 'vault-count';
      badge.textContent = `x${ownedCount}`;
      badge.title = `${ownedCount} owned`;
      badge.setAttribute('aria-label', `${ownedCount} owned`);
      thumb.appendChild(badge);

      const viewerIdx = unlockedVaultEntries.length;
      unlockedVaultEntries.push({ item, ownedCount });

      const thumbBtn = document.createElement('button');
      thumbBtn.type = 'button';
      thumbBtn.className = 'vault-thumb-btn';
      thumbBtn.setAttribute('aria-label', `View ${item.name} full screen`);
      thumbBtn.appendChild(thumb);
      thumbBtn.addEventListener('click', () => openVaultViewer(viewerIdx, thumbBtn));
      card.appendChild(thumbBtn);
    } else {
      card.appendChild(thumb);
    }

    const name = document.createElement('div');
    name.className = 'vault-name';
    name.textContent = item.name;

    const meta = document.createElement('div');
    meta.className = 'vault-meta';
    const sign = document.createElement('span');
    sign.className = 'vault-sign';
    sign.textContent = item.sign || 'Series 1';
    const rarity = document.createElement('span');
    rarity.className = `rarity-tag ${item.rarity}`;
    rarity.textContent = item.rarity;

    meta.appendChild(sign);
    meta.appendChild(rarity);

    card.appendChild(name);
    card.appendChild(meta);
    vaultGrid.appendChild(card);
  }
}

function openVaultViewer(index, triggerEl = null) {
  const entry = unlockedVaultEntries[index];
  if (!entry) return;

  activeViewerIndex = index;
  if (triggerEl) lastViewerTrigger = triggerEl;

  const { item, ownedCount } = entry;
  const rarity = (item.rarity || 'common').toLowerCase();

  vaultViewerName.textContent = item.name;
  vaultViewerRarity.textContent = rarity;
  vaultViewerRarity.className = `rarity-tag ${rarity}`;
  vaultViewerCount.textContent = `x${ownedCount}`;

  vaultViewerMediaWrap.className = 'media-container lightbox-media';
  applyRarityGlow(vaultViewerMediaWrap, rarity);

  vaultViewerPrev.disabled = unlockedVaultEntries.length <= 1;
  vaultViewerNext.disabled = unlockedVaultEntries.length <= 1;

  clearMediaElements(vaultViewerVideo, vaultViewerImage);
  mountCollectibleMedia({
    videoEl: vaultViewerVideo,
    imageEl: vaultViewerImage,
    item,
    errorType: 'vault_media_load_error'
  });

  vaultViewerModal.classList.remove('hidden');
  vaultViewerClose.focus();
}

function stepVaultViewer(delta) {
  if (unlockedVaultEntries.length <= 1) return;
  const nextIndex = (activeViewerIndex + delta + unlockedVaultEntries.length) % unlockedVaultEntries.length;
  openVaultViewer(nextIndex);
}

function toggleViewerFullscreen() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else {
    vaultViewerCard.requestFullscreen().catch(() => {});
  }
}

export function closeVaultViewer() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  clearMediaElements(vaultViewerVideo, vaultViewerImage);
  vaultViewerModal.classList.add('hidden');
  activeViewerIndex = -1;

  if (lastViewerTrigger && typeof lastViewerTrigger.focus === 'function') {
    lastViewerTrigger.focus();
  }
  lastViewerTrigger = null;
}
