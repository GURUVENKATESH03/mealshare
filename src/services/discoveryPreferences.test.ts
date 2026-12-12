import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesDietaryPreferences } from './discoveryPreferences.ts';
test('dietary preferences require explicit positive declarations and exclude unknowns', () => {
  assert.equal(matchesDietaryPreferences({}, { vegetarian: true, nut_free: false }), false);
  assert.equal(matchesDietaryPreferences({ vegetarian: true, nut_free: null }, { vegetarian: true, nut_free: true }), false);
  assert.equal(matchesDietaryPreferences({ vegetarian: true, nut_free: true }, { vegetarian: true, nut_free: true }), true);
  assert.equal(matchesDietaryPreferences({}, { vegetarian: false, nut_free: false }), true);
});
