import { getSupabaseClient } from './supabase.ts';
import type { PublicListing } from './listings.ts';

export interface DiscoveryPreferences {
  vegetarian: boolean; nut_free: boolean; radius_km: number; alerts: boolean;
  latitude: number | null; longitude: number | null;
}
export const defaultPreferences: DiscoveryPreferences = { vegetarian: false, nut_free: false, radius_km: 15, alerts: false, latitude: null, longitude: null };
export async function getDiscoveryPreferences(): Promise<DiscoveryPreferences> {
  const { data, error } = await getSupabaseClient().rpc('mealshare_discovery_preferences');
  if (error) throw error;
  if (!data || typeof data.vegetarian !== 'boolean' || typeof data.nut_free !== 'boolean' || typeof data.alerts !== 'boolean' || ![3, 5, 10, 15, 25].includes(data.radius_km)) throw new Error('Invalid discovery preferences.');
  return data;
}
export async function saveDiscoveryPreferences(details: DiscoveryPreferences) {
  const { error } = await getSupabaseClient().rpc('mealshare_save_discovery_preferences', { details });
  if (error) throw error;
}
export function matchesDietaryPreferences(listing: Pick<PublicListing, 'vegetarian' | 'nut_free'>, preferences: Pick<DiscoveryPreferences, 'vegetarian' | 'nut_free'>) {
  return (!preferences.vegetarian || listing.vegetarian === true) && (!preferences.nut_free || listing.nut_free === true);
}
