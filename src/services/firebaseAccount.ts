import type { SupabaseClient } from '@supabase/supabase-js';
import type { AccountProfile, PublicRole } from './auth.ts';
import { getSupabaseClient } from './supabase.ts';

export type FirebaseAccount = (AccountProfile & { requires_role: false }) | { id: string; full_name: string; role: 'USER'; requires_role: true };

export async function resolveFirebaseAccount(
  details: { name: string; role: PublicRole } | null,
  client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient(),
): Promise<FirebaseAccount | null> {
  if (details && (!details.name.trim() || !['DONOR', 'RECEIVER', 'RUNNER'].includes(details.role))) {
    throw new Error('Provide a name and a valid role.');
  }
  const { data, error } = await client.rpc('mealshare_firebase_account', {
    full_name: details?.name.trim() ?? null,
    requested_role: details?.role ?? null,
  });
  if (error) throw error;
  if (data === null) return null;
  if (typeof data !== 'object' || typeof data.id !== 'string' || typeof data.full_name !== 'string' || typeof data.requires_role !== 'boolean') throw new Error('Invalid account response.');
  if (data.requires_role ? data.role !== 'USER' : !['DONOR', 'RECEIVER', 'RUNNER'].includes(data.role)) throw new Error('Invalid account role.');
  return data as FirebaseAccount;
}
