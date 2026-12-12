import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabase.ts';

export interface PublicListing {
  vegetarian?: boolean | null;
  nut_free?: boolean | null;
  supports_dropoff?: boolean;
  location_precision?: 'coarse';
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  quantity: number | null;
  quantity_unit: string | null;
  city: string | null;
  expiry_time: string;
  pickup_start?: string | null;
  pickup_end?: string | null;
  image_url: string | null;
  latitude: number | null;
  longitude: number | null;
  donor_name?: string | null;
  donor_rating?: number | null;
  rating_count?: number;
}

/** Presentation-only expiry check; the server remains authoritative for claims. */
export function isListingDisplayable(expiryTime: string, now = Date.now(), pickupEnd?: string | null): boolean {
  const expiry = Date.parse(expiryTime);
  if (!Number.isFinite(expiry) || expiry <= now) return false;
  if (pickupEnd == null) return true; // Existing listings may not have structured pickup details.
  const end = Date.parse(pickupEnd);
  return Number.isFinite(end) && end > now;
}

/** Only use hosted HTTPS images from the database. */
export function getListingImageUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export async function getAvailableListings(client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<PublicListing[]> {
  let { data, error } = await client.rpc('mealshare_live_listings');
  // Keep discovery usable while the additive live migration awaits deployment.
  if (error?.code === 'PGRST202') ({ data, error } = await client.rpc('mealshare_list_available'));
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid listings response.');
  return data as PublicListing[];
}
