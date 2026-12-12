import { getSupabaseClient } from './supabase.ts';
export interface ConversationSummary { claim_id: string; title: string; participant_name: string; last_message: string | null; last_message_at: string | null; unread_count: number }
export async function getInbox(): Promise<ConversationSummary[]> {
  const { data, error } = await getSupabaseClient().rpc('mealshare_inbox');
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('Invalid inbox response.');
  return data;
}
