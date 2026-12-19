import { actionToast } from './actionToasts.ts';

type Arguments = Record<string, unknown>;
type Feedback = { success: string | ((args: Arguments) => string); error: string };
const actions: Record<string, Feedback> = {
  mealshare_update_account: { success: 'Your save was successful.', error: 'Could not save your profile. Please try again.' },
  mealshare_save_discovery_preferences: { success: 'Your preferences were saved.', error: 'Could not save your preferences. Please try again.' },
  mealshare_switch_public_role: { success: 'Your account role was updated.', error: 'Could not change your role. Please try again.' },
  mealshare_publish_food_v2: { success: 'Your food listing was published.', error: 'Could not publish your listing. Please try again.' },
  mealshare_create_donation: { success: 'Your food listing was published.', error: 'Could not publish your listing. Please try again.' },
  mealshare_edit_donation: { success: 'Your listing was updated.', error: 'Could not update your listing. Please try again.' },
  mealshare_cancel_donation: { success: 'Your listing was cancelled.', error: 'Could not cancel your listing. Please try again.' },
  mealshare_claim_for_pickup: { success: 'Your food request was sent.', error: 'Could not request this food. Please check its availability.' },
  mealshare_request_courier: { success: 'Your courier request was sent.', error: 'Could not request a courier. Please try again.' },
  mealshare_review_claim: { success: args => args.decision === 'APPROVE' ? 'The food request was approved.' : 'The food request was declined.', error: 'Could not update the request. Please try again.' },
  mealshare_cancel_claim: { success: 'Your food request was cancelled.', error: 'Could not cancel this request. Please try again.' },
  mealshare_start_pickup: { success: 'Pickup started. You’re on your way!', error: 'Could not start this pickup. Please try again.' },
  mealshare_arrive_pickup: { success: 'Your arrival was shared with the donor.', error: 'Could not share your arrival. Please try again.' },
  mealshare_verify_pickup: { success: 'Pickup verified successfully.', error: 'Could not verify this pickup. Please try again.' },
  mealshare_rotate_pickup_code: { success: 'A new handover code was issued.', error: 'Could not renew the handover code. Please try again.' },
  mealshare_confirm_delivery: { success: 'Food received. Delivery confirmed.', error: 'Could not confirm delivery. Please try again.' },
  mealshare_recover_pickup: { success: args => args.action === 'RESET_CODE' ? 'A new handover code was issued.' : args.action === 'COLLECT_SELF' ? 'Pickup changed to self collection.' : args.action === 'UNASSIGN' ? 'You left this pickup.' : 'The reservation was released.', error: 'Could not update this pickup. Please try again.' },
  mealshare_set_saved_listing: { success: args => args.saved ? 'Food added to your saved listings.' : 'Food removed from your saved listings.', error: 'Could not update saved food. Please try again.' },
  mealshare_send_claim_message: { success: 'Your message was sent.', error: 'Could not send your message. Please try again.' },
  mealshare_rate_completed_claim: { success: 'Thank you! Your feedback was saved.', error: 'Could not save your feedback. Please try again.' },
  mealshare_report_listing: { success: 'Your report was submitted for review.', error: 'Could not submit your report. Please try again.' },
  mealshare_report_request_incident: { success: 'Your report was submitted for review.', error: 'Could not submit your report. Please try again.' },
  mealshare_resolve_report: { success: 'The report was marked as resolved.', error: 'Could not resolve this report. Please try again.' },
  mealshare_remove_reported_listing: { success: 'The reported listing was removed.', error: 'Could not remove this listing. Please try again.' },
  mealshare_mark_notification_read: { success: 'Notification marked as read.', error: 'Could not update this notification. Please try again.' },
};

const verificationErrors: Record<string, string> = {
  INVALID: 'That handover code is incorrect. Please try again.',
  LOCKED: 'This handover code is locked. Request a new code.',
  EXPIRED: 'This handover code has expired. Request a new code.',
  WINDOW_CLOSED: 'The pickup window has closed.',
  USED: 'This handover code has already been used.',
  UNAVAILABLE: 'This pickup is no longer available for verification.',
};

/** UI feedback only: never changes the response or reports routine/background reads. */
export function withDatabaseActionFeedback(request: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const rpc = new URL(url, 'http://localhost').pathname.match(/\/rest\/v1\/rpc\/([^/]+)$/)?.[1];
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const feedback = method === 'POST' && rpc ? actions[rpc] : undefined;
    if (!feedback) return request(input, init);
    let args: Arguments = {};
    try {
      const body = init?.body;
      const parsed = typeof body === 'string' ? JSON.parse(body) : input instanceof Request ? await input.clone().json() : null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) args = parsed;
    } catch { /* The request itself remains authoritative. */ }
    let response: Response;
    try { response = await request(input, init); }
    catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) actionToast.error(feedback.error);
      throw error;
    }
    // Do not consume the caller's response body or turn feedback errors into API failures.
    let result: unknown;
    try { const text = await response.clone().text(); result = text ? JSON.parse(text) : null; }
    catch (error) { if (!(error instanceof Error && error.name === 'AbortError')) actionToast.error(feedback.error); return response; }
    if (!response.ok) {
      const code = result && typeof result === 'object' && 'code' in result ? result.code : null;
      if (!(rpc === 'mealshare_publish_food' && code === 'PGRST202')) actionToast.error(feedback.error);
    } else if (rpc === 'mealshare_verify_pickup' && (!result || typeof result !== 'object' || !('status' in result) || result.status !== 'VERIFIED')) {
      const status = result && typeof result === 'object' && 'status' in result ? String(result.status) : '';
      actionToast.error(verificationErrors[status] ?? feedback.error);
    } else {
      actionToast.success(typeof feedback.success === 'function' ? feedback.success(args) : feedback.success);
    }
    return response;
  };
}
