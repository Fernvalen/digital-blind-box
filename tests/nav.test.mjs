import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_NAV_ITEMS,
  buildAppUrl,
  getTabPageTitle,
  getTabQueryValue,
  isPlainLeftClick,
  parseTabFromSearch,
  updateSearchWithTab
} from '../src/lib/nav.js';

test('parseTabFromSearch parses valid tabs case-insensitively and defaults to UNBOX', () => {
  assert.equal(parseTabFromSearch(''), 'UNBOX');
  assert.equal(parseTabFromSearch('?tab=unbox'), 'UNBOX');
  assert.equal(parseTabFromSearch('?tab=vault'), 'VAULT');
  assert.equal(parseTabFromSearch('?tab=HISTORY'), 'HISTORY');
  assert.equal(parseTabFromSearch('?u=tok_alice&tab=vault'), 'VAULT');
  assert.equal(parseTabFromSearch('?tab=unknown'), 'UNBOX');
});

test('buildAppUrl encodes tab and optional legacy token', () => {
  assert.equal(buildAppUrl('UNBOX'), '/app?tab=unbox');
  assert.equal(buildAppUrl('VAULT'), '/app?tab=vault');
  assert.equal(buildAppUrl('HISTORY', 'tok_alice_123'), '/app?tab=history&u=tok_alice_123');
  assert.equal(buildAppUrl('VAULT', '   '), '/app?tab=vault');
});

test('updateSearchWithTab updates tab while preserving other query params', () => {
  assert.equal(updateSearchWithTab('', 'VAULT'), '?tab=vault');
  assert.equal(updateSearchWithTab('?u=tok_bob&tab=unbox', 'HISTORY'), '?u=tok_bob&tab=history');
});

test('getTabQueryValue, getTabPageTitle, and APP_NAV_ITEMS stay aligned', () => {
  assert.equal(APP_NAV_ITEMS.length, 3);
  for (const item of APP_NAV_ITEMS) {
    assert.equal(getTabQueryValue(item.id), item.param);
    assert.equal(getTabPageTitle(item.id), item.title);
  }
});

test('isPlainLeftClick detects unmodified primary clicks only', () => {
  assert.equal(
    isPlainLeftClick({ button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }),
    true
  );
  assert.equal(
    isPlainLeftClick({ button: 1, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false }),
    false
  );
  assert.equal(
    isPlainLeftClick({ button: 0, metaKey: true, ctrlKey: false, shiftKey: false, altKey: false }),
    false
  );
  assert.equal(
    isPlainLeftClick({ button: 0, metaKey: false, ctrlKey: true, shiftKey: false, altKey: false }),
    false
  );
});
