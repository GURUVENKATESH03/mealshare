import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseClient } from './supabase.ts';

export interface DonationDraft {
  vegetarian?: boolean | null;
  nut_free?: boolean | null;
  title: string;
  category_id: string;
  description: string;
  base_description?: string;
  quantity: number;
  quantity_unit: string;
  city: string;
  pickup_address: string;
  latitude: number;
  longitude: number;
  expiry_time: string;
  image_url: string | null;
  food_type?: string;
  prepared_at?: string | null;
  allergens?: string;
  storage_instructions?: string;
  pickup_start?: string;
  pickup_end?: string;
  time_zone?: string;
  handling_acknowledged?: boolean;
}

export interface FoodCategory { id: string; name: string }
export async function getCategories(client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<FoodCategory[]> {
  const { data, error } = await client.rpc('mealshare_categories');
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid categories response.');
  return data as FoodCategory[];
}

export async function createDonation(draft: DonationDraft, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<string> {
  if (!Number.isFinite(draft.latitude) || draft.latitude < -90 || draft.latitude > 90 || !Number.isFinite(draft.longitude) || draft.longitude < -180 || draft.longitude > 180) throw new Error('Invalid pickup coordinates.');
  let { data, error } = await client.rpc('mealshare_publish_food', { details: draft });
  if (error?.code === 'PGRST202') {
    if (draft.vegetarian != null || draft.nut_free != null) throw new Error('Dietary declarations are awaiting a server update. Leave them unknown to publish without declarations.');
    ({ data, error } = await client.rpc('mealshare_create_donation', { details: draft }));
  }
  if (error) throw error;
  if (typeof data !== 'string') throw new Error('Invalid donation response.');
  return data;
}

export async function claimDonation(id: string, pickupMode: 'SELF' | 'RUNNER', client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(id)) throw new Error('Invalid donation.');
  const { error } = await client.rpc('mealshare_claim_for_pickup', { donation_id: id, pickup_mode: pickupMode });
  if (error) throw new Error(error.message);
}

export async function requestCourier(id: string, address: string, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  const dropoffAddress = address.trim();
  if (!/^\d+$/.test(id) || !dropoffAddress || dropoffAddress.length > 250) throw new Error('Enter a drop-off address of up to 250 characters.');
  const { error } = await client.rpc('mealshare_request_courier', { donation_id: id, dropoff_address: dropoffAddress });
  if (error) throw new Error(error.message);
}

export type PickupRecoveryAction = 'RELEASE' | 'UNASSIGN' | 'RESET_CODE' | 'COLLECT_SELF';

export async function recoverPickup(claimId: string, action: PickupRecoveryAction, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(claimId)) throw new Error('Invalid request.');
  const { error } = await client.rpc('mealshare_recover_pickup', { claim_id: claimId, action });
  if (error) throw error;
}

export async function reportRequestIncident(claimId: string, reason: string, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  const text = reason.trim();
  if (!/^\d+$/.test(claimId) || text.length < 10 || text.length > 250) throw new Error('Describe what happened in 10 to 250 characters.');
  const { error } = await client.rpc('mealshare_report_request_incident', { claim_id: claimId, reason: text });
  if (error) throw error;
}

export interface ClaimSummary {
  pickup_status?: string | null;
  can_release?: boolean;
  can_report_incident?: boolean;
  can_collect_self?: boolean;
  id: string;
  title: string;
  receiver_name: string;
  status: string;
  requested_at: string | null;
  pickup_mode: 'SELF' | 'RUNNER';
  runner_assigned: boolean;
  pickup_started: boolean;
}

export interface RunnerJob { id: string; title: string; city: string | null }
export interface PickupSummary {
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  arrived_at?: string | null;
  id: string;
  claim_id: string;
  title: string;
  pickup_address: string | null;
  dropoff_address?: string | null;
  city: string | null;
  pickup_status: string;
  pickup_mode: string;
  verification_code: string | null;
  otp_expires_at: string | null;
  donor_can_verify: boolean;
  can_share_location: boolean;
  can_clear_location?: boolean;
  can_release?: boolean;
  can_unassign?: boolean;
  can_reset_code?: boolean;
  can_report_incident?: boolean;
  needs_follow_up?: boolean | null;
  latitude: number | null;
  longitude: number | null;
  last_location_update: string | null;
}
export interface DonorListing { id: string; title: string; status: string; expiry_time: string | null }

export async function getMyDonations(client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<DonorListing[]> {
  const { data, error } = await client.rpc('mealshare_my_donations');
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid donations response.');
  return data as DonorListing[];
}

export async function cancelDonation(id: string, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(id)) throw new Error('Invalid donation.');
  const { error } = await client.rpc('mealshare_cancel_donation', { donation_id: id });
  if (error) throw error;
}

export async function getRunnerJobs(client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<RunnerJob[]> {
  const { data, error } = await client.rpc('mealshare_runner_jobs');
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid courier jobs response.');
  return data as RunnerJob[];
}

export async function startPickup(id: string, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(id)) throw new Error('Invalid request.');
  const { error } = await client.rpc('mealshare_start_pickup', { claim_id: id });
  if (error) throw error;
}

export async function cancelClaim(id: string, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(id)) throw new Error('Invalid request.');
  const { error } = await client.rpc('mealshare_cancel_claim', { claim_id: id });
  if (error) throw error;
}

export async function renewPickupCode(id: string, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(id)) throw new Error('Invalid pickup.');
  const { error } = await client.rpc('mealshare_rotate_pickup_code', { tracking_id: id });
  if (error) throw error;
}

export async function updatePickupLocation(id: string, latitude: number, longitude: number, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(id) || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw new Error('Invalid pickup location.');
  const { error } = await client.rpc('mealshare_update_pickup_location', { tracking_id: id, latitude, longitude });
  if (error) throw error;
}

export async function clearPickupLocation(id: string, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(id)) throw new Error('Invalid pickup.');
  const { error } = await client.rpc('mealshare_clear_pickup_location', { tracking_id: id });
  if (error) throw error;
}

export async function getMyPickups(client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<PickupSummary[]> {
  let { data, error } = await client.rpc('mealshare_live_pickups');
  if (error?.code === 'PGRST202') ({ data, error } = await client.rpc('mealshare_my_pickups'));
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid pickups response.');
  return data as PickupSummary[];
}

export async function verifyPickup(id: string, code: string, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<{ status: string; remaining_attempts?: number }> {
  if (!/^\d+$/.test(id) || !/^\d{6}$/.test(code)) throw new Error('Enter the six-digit handover code.');
  const { data, error } = await client.rpc('mealshare_verify_pickup', { tracking_id: id, entered_code: code });
  if (error) throw error;
  if (!data || typeof data.status !== 'string') throw new Error('Invalid verification response.');
  return data as { status: string; remaining_attempts?: number };
}

export async function confirmDelivery(id: string, client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(id)) throw new Error('Invalid pickup.');
  const { error } = await client.rpc('mealshare_confirm_delivery', { tracking_id: id });
  if (error) throw error;
}

export async function getMyClaims(client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<ClaimSummary[]> {
  let { data, error } = await client.rpc('mealshare_live_claims');
  if (error?.code === 'PGRST202') ({ data, error } = await client.rpc('mealshare_my_claims'));
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid requests response.');
  return data as ClaimSummary[];
}

export async function reviewClaim(id: string, decision: 'APPROVE' | 'REJECT', client: Pick<SupabaseClient, 'rpc'> = getSupabaseClient()): Promise<void> {
  if (!/^\d+$/.test(id)) throw new Error('Invalid request.');
  const { error } = await client.rpc('mealshare_review_claim', { claim_id: id, decision });
  if (error) throw error;
}
