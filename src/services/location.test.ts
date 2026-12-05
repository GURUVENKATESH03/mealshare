import test from 'node:test';
import assert from 'node:assert/strict';
import { loadLocation, parseCoordinates, saveLocation, clearLocation } from './location.ts';

test('coordinates reject empty, invalid and out of range values', () => {
  for (const [lat, lng] of [['', '0'], ['0', ' '], ['91', '0'], ['0', '181'], ['NaN', '0'], ['Infinity', '0']]) assert.equal(parseCoordinates(lat, lng), null);
  assert.deepEqual(parseCoordinates('0', '-180'), { latitude: 0, longitude: -180 });
});

test('saved locations are validated and storage failures are tolerated', () => {
  let value: string | null = null;
  const store = { getItem: () => value, setItem: (_: string, next: string) => { value = next; }, removeItem: () => { value = null; } };
  saveLocation(store, { latitude: 12, longitude: 77 });
  assert.deepEqual(loadLocation(store), { latitude: 12, longitude: 77 });
  value = '{bad'; assert.equal(loadLocation(store), null);
  value = JSON.stringify({ latitude: 91, longitude: 0 }); assert.equal(loadLocation(store), null);
  clearLocation(store); assert.equal(value, null);
  assert.equal(loadLocation({ getItem() { throw Error('denied'); } }), null);
});
