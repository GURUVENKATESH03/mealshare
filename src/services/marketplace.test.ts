import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { claimDonation, confirmDelivery, createDonation } from './marketplace.ts';

test('claim rejects non-numeric listing identifiers without a database call', async () => {
  let called = false;
  const client = { rpc: async () => { called = true; return { error: null }; } } as unknown as Pick<SupabaseClient, 'rpc'>;
  await assert.rejects(claimDonation('1;DROP TABLE donations', 'SELF', client), /Invalid donation/);
  assert.equal(called, false);
});

test('donation creation passes the draft as data to the trusted function', async () => {
  let request: unknown;
  const client = { rpc: async (name: string, params: unknown) => { request = { name, params }; return { data: '42', error: null }; } } as unknown as Pick<SupabaseClient, 'rpc'>;
  const draft = { title: 'Bread', category_id: '1', description: 'Fresh', quantity: 2, quantity_unit: 'loaves', city: 'Town', pickup_address: 'Main St', latitude: 1, longitude: 2, expiry_time: '2030-01-01T00:00:00.000Z', image_url: null };
  assert.equal(await createDonation(draft, client), '42');
  assert.deepEqual(request, { name: 'mealshare_publish_food_v2', params: { details: draft } });
});

test('invalid donation coordinates do not reach the API', async () => {
  let called = false;
  const client = { rpc: async () => { called = true; return { data: '42', error: null }; } } as unknown as Pick<SupabaseClient, 'rpc'>;
  const draft = { title: 'Bread', category_id: '1', description: 'Fresh', quantity: 2, quantity_unit: 'loaves', city: 'Town', pickup_address: 'Main St', latitude: NaN, longitude: 2, expiry_time: '2030-01-01T00:00:00.000Z', image_url: null };
  await assert.rejects(createDonation(draft, client), /coordinates/);
  assert.equal(called, false);
});

test('publishing never drops dietary declarations when the backend migration is absent', async () => {
  const calls: string[] = [];
  const client = { rpc: async (name: string) => { calls.push(name); return { data: null, error: { code: 'PGRST202' } }; } } as unknown as Pick<SupabaseClient, 'rpc'>;
  const draft = { title: 'Bread', category_id: '1', description: 'Fresh', quantity: 2, quantity_unit: 'loaves', city: 'Town', pickup_address: 'Main St', latitude: 1, longitude: 2, expiry_time: '2030-01-01T00:00:00.000Z', image_url: null, vegetarian: true };
  await assert.rejects(createDonation(draft, client), /awaiting a server update/);
  await assert.rejects(createDonation({ ...draft, vegetarian: null }, client), /awaiting a server update/);
  assert.deepEqual(calls, ['mealshare_publish_food_v2', 'mealshare_publish_food_v2']);
});

test('delivery confirmation validates the pickup id and calls the server', async () => {
  let request: unknown;
  const client = { rpc: async (name: string, params: unknown) => { request = { name, params }; return { error: null }; } } as unknown as Pick<SupabaseClient, 'rpc'>;
  await assert.rejects(confirmDelivery('not-an-id', client), /Invalid pickup/);
  assert.equal(request, undefined);
  await confirmDelivery('42', client);
  assert.deepEqual(request, { name: 'mealshare_confirm_delivery', params: { tracking_id: '42' } });
});

