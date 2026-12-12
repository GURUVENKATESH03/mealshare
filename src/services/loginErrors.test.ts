import test from 'node:test';
import assert from 'node:assert/strict';
import { accountConnectionError, googleSignInError, loginErrorDetails } from './loginErrors.ts';

test('Supabase plain-object diagnostics retain the actual RPC error without credentials', () => {
  assert.deepEqual(loginErrorDetails({ code: 'PGRST202', message: 'Function not found', details: 'Searched public', hint: 'Reload schema cache', access_token: 'secret' }), {
    code: 'PGRST202', message: 'Function not found', details: 'Searched public', hint: 'Reload schema cache',
  });
});

test('unreachable backend reports account service failure after Google authentication', () => {
  assert.match(accountConnectionError({ message: 'TypeError: Failed to fetch' }), /signed in with Google.*could not reach/);
  assert.match(accountConnectionError({ code: '42501', message: 'permission denied' }), /signed in with Google.*could not load your profile/);
});

test('Google popup failures give recovery instructions appropriate to the actual failure', () => {
  assert.match(googleSignInError({ code: 'auth/popup-blocked' }), /Allow popups/);
  assert.match(googleSignInError({ code: 'auth/popup-closed-by-user' }), /cancelled/);
  assert.doesNotMatch(googleSignInError(new Error('unknown')), /Supabase|profile/);
});

test('verified email errors remain distinct and malformed errors are safe', () => {
  assert.equal(accountConnectionError(new Error('A verified Google email address is required.')), 'A verified Google email address is required.');
  assert.deepEqual(loginErrorDetails(null), {});
  assert.deepEqual(loginErrorDetails('unknown'), {});
});
