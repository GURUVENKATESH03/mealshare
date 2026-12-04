import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabase.ts';

export type PublicRole = 'DONOR' | 'RECEIVER' | 'RUNNER';
export type AccountRole = PublicRole | 'ADMIN';
export interface AccountProfile { id: string; full_name: string; role: AccountRole }

export interface SignupDetails {
  email: string;
  password: string;
  fullName: string;
  role: PublicRole;
}

const PUBLIC_ROLES: readonly string[] = ['DONOR', 'RECEIVER', 'RUNNER'];

/** Auth metadata is a signup request, never an authorization decision. */
export function createAuthService(client: Pick<SupabaseClient, 'auth' | 'rpc'> = getSupabaseClient()) {
  return {
    async getSessionUser() {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      return data.session?.user ?? null;
    },
    async signInWithGoogle(redirectTo: string) {
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (error) throw error;
      return data;
    },
    async signIn(email: string, password: string) {
      const result = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      return result.data;
    },
    async signUp(details: SignupDetails) {
      const fullName = details.fullName.trim();
      if (!fullName || !details.email.trim() || !details.password || !PUBLIC_ROLES.includes(details.role)) {
        throw new Error('Provide a name, email, password and a valid public role.');
      }
      const result = await client.auth.signUp({
        email: details.email.trim(),
        password: details.password,
        options: { data: { full_name: fullName, requested_role: details.role } },
      });
      if (result.error) throw result.error;
      return result.data;
    },
    async signOut() {
      const { error } = await client.auth.signOut();
      if (error) throw error;
    },
    async getProfile(): Promise<AccountProfile | null> {
      const { data, error } = await client.rpc('mealshare_get_profile');
      if (error) throw error;
      if (data === null) return null;
      if (!data || typeof data.id !== 'string' || typeof data.full_name !== 'string' || !['DONOR', 'RECEIVER', 'RUNNER', 'ADMIN'].includes(data.role)) {
        throw new Error('Invalid account profile.');
      }
      return data as AccountProfile;
    },
    async ensureProfile(fullName: string, requestedRole: PublicRole) {
      const name = fullName.trim();
      if (!name || !PUBLIC_ROLES.includes(requestedRole)) {
        throw new Error('Provide a name and a valid public role.');
      }
      const { data, error } = await client.rpc('mealshare_ensure_profile', {
        requested_name: name,
        requested_role: requestedRole,
      });
      if (error) throw error;
      return data as AccountProfile;
    },
  };
}
