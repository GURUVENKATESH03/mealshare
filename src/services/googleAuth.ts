/** Supabase's public settings endpoint reports whether the Google provider is enabled. */
export async function isGoogleSignInEnabled(url: string, publishableKey: string, request: typeof fetch = fetch): Promise<boolean> {
  if (!url || !publishableKey) throw new Error('Supabase is not configured.');
  const response = await request(`${url.replace(/\/$/, '')}/auth/v1/settings`, { headers: { apikey: publishableKey } });
  if (!response.ok) throw new Error('Could not check Google sign-in availability.');
  const settings = await response.json() as { external?: { google?: boolean } };
  return settings.external?.google === true;
}
