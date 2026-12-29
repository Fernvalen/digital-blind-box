import test from 'node:test';
import assert from 'node:assert/strict';
import { formatClaimCode } from '../public/js/code-input.js';

test('formatClaimCode formats raw and segmented codes cleanly', () => {
  assert.equal(formatClaimCode('boxalic5b8c66'), 'BOX-ALIC-5B8C66');
  assert.equal(formatClaimCode('box-eva-57621a'), 'BOX-EVA-57621A');
  assert.equal(formatClaimCode('box', { trailingDash: true }), 'BOX-');
  assert.equal(formatClaimCode('box', { trailingDash: false }), 'BOX');
  assert.equal(formatClaimCode('box-alic-', { trailingDash: false }), 'BOX-ALIC');
});
