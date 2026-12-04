import test from 'node:test';
import assert from 'node:assert/strict';
import { formatFoodSafetyDetails, validatePickupWindow } from './foodSafety.ts';

const details = { description: 'Fresh bread', foodType: 'Prepared', preparedAt: '', allergens: 'Contains wheat', storage: 'Keep cool', pickupWindow: 'Today 4–5 pm' };

test('listing safety information identifies donor-provided details', () => {
  const text = formatFoodSafetyDetails(details);
  assert.match(text, /Ingredients and allergens \(donor-provided\): Contains wheat/);
  assert.match(text, /Pickup window: Today 4–5 pm/);
});

test('pickup windows must be ordered, still open, and end by the use-by time', () => {
  const now = Date.parse('2026-12-01T10:00:00Z');
  const start = '2026-12-01T11:00:00Z';
  const end = '2026-12-01T12:00:00Z';
  const expiry = '2026-12-01T13:00:00Z';
  assert.deepEqual(validatePickupWindow(start, end, expiry, now), { start: '2026-12-01T11:00:00.000Z', end: '2026-12-01T12:00:00.000Z' });
  assert.throws(() => validatePickupWindow(end, start, expiry, now), /window/);
  assert.throws(() => validatePickupWindow(start, expiry, end, now), /use-by/);
  assert.throws(() => validatePickupWindow(start, end, expiry, Date.parse('2026-12-01T12:00:00Z')), /future/);
});

test('listing safety information cannot omit required details or use a future preparation time', () => {
  assert.throws(() => formatFoodSafetyDetails({ ...details, allergens: ' ' }), /Complete/);
  assert.throws(() => formatFoodSafetyDetails({ ...details, preparedAt: '2999-01-01T10:00' }), /preparation time/);
});
