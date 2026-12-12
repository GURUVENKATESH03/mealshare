type ErrorFields = { code?: string; message?: string; details?: string; hint?: string };

/** Preserve Supabase's plain-object errors without logging users or auth tokens. */
export function loginErrorDetails(error: unknown): ErrorFields {
  if (!error || typeof error !== 'object') return {};
  const result: ErrorFields = {};
  for (const key of ['code', 'message', 'details', 'hint'] as const) {
    const value = (error as Record<string, unknown>)[key];
    if (typeof value === 'string') result[key] = value;
  }
  return result;
}

export function googleSignInError(error: unknown): string {
  switch (loginErrorDetails(error).code) {
    case 'auth/popup-closed-by-user': return 'Sign-in was cancelled. Choose Continue with Google to try again.';
    case 'auth/cancelled-popup-request': return 'Another sign-in is already in progress. Please try again.';
    case 'auth/popup-blocked': return 'Your browser blocked the Google sign-in window. Allow popups for this site and try again.';
    case 'auth/network-request-failed': return 'Could not reach Google sign-in. Check your connection and try again.';
    default: return 'Could not sign in with Google. Please try again.';
  }
}

export function accountConnectionError(error: unknown): string {
  const { message = '' } = loginErrorDetails(error);
  if (message === 'A verified Google email address is required.') return message;
  if (/fetch|network|load failed/i.test(message)) {
    return 'You are signed in with Google, but FoodSaver could not reach its account service. Please try again shortly.';
  }
  return 'You are signed in with Google, but FoodSaver could not load your profile. Please retry the account connection.';
}
