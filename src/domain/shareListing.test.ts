import test from 'node:test';
import assert from 'node:assert/strict';
import { formatListingShare } from './shareListing.ts';
import type { PublicListing } from '../services/listings.ts';

test('share summary includes useful public details and omits precise location and description', () => {
  const listing: PublicListing = { id: '1', title: 'Bread', quantity: 2, quantity_unit: 'loaves', city: 'Town', expiry_time: '2030-01-01T12:00:00Z', description: 'Private address 42 Main St', category: null, image_url: null, latitude: 12.1234, longitude: 77.1234 };
  const text = formatListingShare(listing, 'https://example.com/');
  assert.match(text, /Food available: Bread/);
  assert.match(text, /2 loaves · Town/);
  assert.match(text, /availability may change/);
  assert.doesNotMatch(text, /42 Main St|12\.1234|77\.1234/);
});
