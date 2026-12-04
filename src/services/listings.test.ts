import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getAvailableListings, getListingImageUrl, isListingDisplayable } from './listings.ts';

test('expired or invalid listing times are not displayed', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  assert.equal(isListingDisplayable('2026-12-01T12:00:01Z', now), true);
  assert.equal(isListingDisplayable('2026-12-01T12:00:00Z', now), false);
  assert.equal(isListingDisplayable('invalid', now), false);
  assert.equal(isListingDisplayable('2026-12-01T14:00:00Z', now, '2026-12-01T12:00:00Z'), false);
  assert.equal(isListingDisplayable('2026-12-01T14:00:00Z', now, 'invalid'), false);
  assert.equal(isListingDisplayable('2026-12-01T14:00:00Z', now, '2026-12-01T13:00:00Z'), true);
  assert.equal(isListingDisplayable('2026-12-01T14:00:00Z', now, null), true);
});

test('only valid HTTPS listing images can be rendered', () => {
  assert.equal(getListingImageUrl('https://example.com/food.jpg'), 'https://example.com/food.jpg');
  assert.equal(getListingImageUrl('javascript:alert(1)'), null);
  assert.equal(getListingImageUrl('/src/assets/demo.jpg'), null);
  assert.equal(getListingImageUrl('https://user:password@example.com/food.jpg'), null);
  assert.equal(getListingImageUrl(null), null);
});

test('listings service rejects malformed server responses', async () => {
  const client = { rpc: async () => ({ data: {}, error: null }) } as unknown as Pick<SupabaseClient, 'rpc'>;
  await assert.rejects(getAvailableListings(client), /Invalid listings response/);
});
