import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAuthService, type PublicRole } from './auth.ts';

test('signup rejects a privileged role before calling Supabase', async () => {
  let called = false;
  const client = { auth: { signUp: async () => { called = true; } } } as unknown as Pick<SupabaseClient, 'auth' | 'rpc'>;
  const auth = createAuthService(client);
  await assert.rejects(auth.signUp({ email: 'test@example.com', password: 'test-password', fullName: 'Test', role: 'ADMIN' as PublicRole }));
  assert.equal(called, false);
});

test('signup sends the requested courier role without granting it locally', async () => {
  let request: unknown;
  const client = { auth: { signUp: async (value: unknown) => { request = value; return { data: { user: null, session: null }, error: null }; } } } as unknown as Pick<SupabaseClient, 'auth' | 'rpc'>;
  const auth = createAuthService(client);
  await auth.signUp({ email: ' runner@example.com ', password: 'test-password', fullName: ' Runner ', role: 'RUNNER' });
  assert.deepEqual(request, { email: 'runner@example.com', password: 'test-password', options: { data: { full_name: 'Runner', requested_role: 'RUNNER' } } });
});

test('Google sign-in uses the requested redirect URL', async () => {
  let request: unknown;
  const client = { auth: { signInWithOAuth: async (value: unknown) => { request = value; return { data: { provider: 'google', url: 'https://example.com' }, error: null }; } } } as unknown as Pick<SupabaseClient, 'auth' | 'rpc'>;
  await createAuthService(client).signInWithGoogle('http://localhost:4173/');
  assert.deepEqual(request, { provider: 'google', options: { redirectTo: 'http://localhost:4173/' } });
});
