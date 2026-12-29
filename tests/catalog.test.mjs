import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const catalogPath = path.resolve('worker/catalog.json');
const assetsDir = path.resolve('public');

test('catalog.json items have valid weights, rarities, and existing asset files', () => {
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  assert.ok(Array.isArray(catalog.items) && catalog.items.length > 0);

  const validRarities = new Set(['common', 'rare', 'secret']);
  const seenIds = new Set();

  for (const item of catalog.items) {
    assert.ok(item.id && !seenIds.has(item.id), `Duplicate or missing id: ${item.id}`);
    seenIds.add(item.id);
    assert.ok(validRarities.has(item.rarity), `Invalid rarity for ${item.id}: ${item.rarity}`);
    assert.ok(typeof item.weight === 'number' && item.weight > 0, `Invalid weight for ${item.id}`);

    if (item.poster) {
      const posterFile = path.join(assetsDir, item.poster.replace(/^\/+/, ''));
      assert.ok(fs.existsSync(posterFile), `Missing poster file for ${item.id}: ${posterFile}`);
    }
    if (item.media) {
      const mediaFile = path.join(assetsDir, item.media.replace(/^\/+/, ''));
      assert.ok(fs.existsSync(mediaFile), `Missing media file for ${item.id}: ${mediaFile}`);
    }
  }
});
