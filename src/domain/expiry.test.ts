import test from 'node:test';
import assert from 'node:assert/strict';
import { expiryLabel } from './expiry.ts';
test('expiry countdown respects the earlier pickup deadline and changes with time', () => {
  const now = Date.parse('2026-12-12T12:00:00Z');
  assert.equal(expiryLabel('2026-12-12T13:00:00Z', now), 'Expires in 1h 0m');
  assert.equal(expiryLabel('2026-12-12T13:00:00Z', now, '2026-12-12T12:42:00Z'), 'Expires in 42m');
  assert.equal(expiryLabel('2026-12-12T13:00:00Z', now + 3600000), 'Expired');
  assert.equal(expiryLabel('invalid', now), 'Expiry unavailable');
});
