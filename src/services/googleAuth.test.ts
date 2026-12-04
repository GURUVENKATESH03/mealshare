import test from 'node:test';
import assert from 'node:assert/strict';
import { isGoogleSignInEnabled } from './googleAuth.ts';

test('Google availability reflects the Supabase provider settings', async () => {
  const request = (async () => new Response(JSON.stringify({ external: { google: false } }), { status: 200 })) as typeof fetch;
  assert.equal(await isGoogleSignInEnabled('https://example.supabase.co', 'public-key', request), false);
});

test('Google availability reports settings failures', async () => {
  const request = (async () => new Response('', { status: 503 })) as typeof fetch;
  await assert.rejects(isGoogleSignInEnabled('https://example.supabase.co', 'public-key', request), /Could not check/);
});
