import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getFirebaseIdToken } from './firebaseAuth.ts';
import { withDatabaseActionFeedback } from './databaseActionFeedback.ts';

/** Keep the session in this browser tab across reloads, until sign-out or tab closure. */
export function createSupabaseClient(url: string, publishableKey: string): SupabaseClient {
  if (!url || !publishableKey) {
    throw new Error('Supabase URL and publishable key must be configured.');
  }

  return createClient(url, publishableKey, {
    global: { fetch: withDatabaseActionFeedback((...args) => globalThis.fetch(...args)) },
    auth: { persistSession: true, storage: typeof window === 'undefined' ? undefined : window.sessionStorage, autoRefreshToken: true, detectSessionInUrl: true },
  });
}

/** A separate client for a registered third-party identity provider. */
export function createFirebaseSupabaseClient(
  url: string,
  publishableKey: string,
  getAccessToken: () => Promise<string | null>,
): SupabaseClient {
  if (!url || !publishableKey) {
    throw new Error('Supabase URL and publishable key must be configured.');
  }
  return createClient(url, publishableKey, { accessToken: getAccessToken, global: { fetch: withDatabaseActionFeedback((...args) => globalThis.fetch(...args)) } });
}

let client: SupabaseClient | undefined;

export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    const url = import.meta.env.VITE_SUPABASE_URL ?? '';
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';
    client = import.meta.env.VITE_AUTH_PROVIDER === 'firebase'
      ? createFirebaseSupabaseClient(url, key, getFirebaseIdToken)
      : createSupabaseClient(url, key);
  }
  return client;
}
