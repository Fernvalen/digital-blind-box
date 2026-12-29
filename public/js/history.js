import { state, getCatalogItem, getUserAccessToken } from './state.js';

const historyCountText = document.getElementById('history-count-text');
const historyList = document.getElementById('history-list');

export function renderHistory() {
  historyCountText.textContent = `${state.pulls.length} Redemption${state.pulls.length === 1 ? '' : 's'}`;
  historyList.replaceChildren();

  if (state.pulls.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent = getUserAccessToken()
      ? 'No boxes opened yet. Head to Unbox to redeem your first code!'
      : 'Open a box or visit with your collector link (?u=...) to view history.';
    historyList.appendChild(empty);
    return;
  }

  for (const pull of state.pulls) {
    const item = getCatalogItem(pull.catalog_item_id);
    const row = document.createElement('div');
    row.className = 'history-row';

    const left = document.createElement('div');
    left.className = 'history-left';
    if (item?.poster) {
      const img = document.createElement('img');
      img.src = item.poster;
      img.alt = item.name;
      left.appendChild(img);
    }

    const textWrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'history-title';
    title.textContent = item ? item.name : pull.catalog_item_id;

    const sub = document.createElement('div');
    sub.className = 'history-sub';
    const dateLabel = pull.created_at_utc ? new Date(pull.created_at_utc).toLocaleString() : '';
    const sourceLabel = pull.claim_code === 'DAILY_FREE' ? 'Daily Free Pull' : pull.claim_code;
    sub.textContent = sourceLabel ? `${sourceLabel} • ${dateLabel}` : dateLabel;

    textWrap.appendChild(title);
    textWrap.appendChild(sub);
    left.appendChild(textWrap);

    const right = document.createElement('div');
    right.className = 'history-right';

    if (pull.is_new_unlock) {
      const newBadge = document.createElement('span');
      newBadge.className = 'unlock-badge';
      newBadge.textContent = 'NEW';
      right.appendChild(newBadge);
    }

    const rarity = document.createElement('span');
    const r = (pull.rarity || 'common').toLowerCase();
    rarity.className = `rarity-tag ${r}`;
    rarity.textContent = r;
    right.appendChild(rarity);

    row.appendChild(left);
    row.appendChild(right);
    historyList.appendChild(row);
  }
}
