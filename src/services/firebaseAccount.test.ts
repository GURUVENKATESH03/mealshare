import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolveFirebaseAccount } from './firebaseAccount.ts';

test('a new Firebase user requests role selection when no profile exists', async () => {
  const client = { rpc: async () => ({ data: null, error: null }) } as unknown as Pick<SupabaseClient, 'rpc'>;
  assert.equal(await resolveFirebaseAccount(null, client), null);
});

test('a returning verified Firebase user receives the existing database profile', async () => {
  const existing = { id: '42', full_name: 'Existing', role: 'DONOR', requires_role: false };
  const client = { rpc: async () => ({ data: existing, error: null }) } as unknown as Pick<SupabaseClient, 'rpc'>;
  assert.deepEqual(await resolveFirebaseAccount(null, client), existing);
});

test('Firebase profile setup rejects administrative roles locally', async () => {
  let called = false;
  const client = { rpc: async () => { called = true; return { data: null, error: null }; } } as unknown as Pick<SupabaseClient, 'rpc'>;
  await assert.rejects(resolveFirebaseAccount({ name: 'Test', role: 'ADMIN' as never }, client));
  assert.equal(called, false);
});
