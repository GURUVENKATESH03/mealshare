import { useEffect, useState, type FormEvent } from 'react';
import type { AccountProfile } from '../services/auth.ts';
import { getMyClaims, getMyPickups } from '../services/marketplace.ts';
import { getSupabaseClient } from '../services/supabase.ts';
import { usePilotCapabilities } from '../services/pilotCapabilities.ts';
import { DiscoveryPreferences } from './DiscoveryPreferences.tsx';

type Details = { full_name: string; city: string | null; organization_name: string | null; phone_number: string | null };

export function AccountOverview({ profile, revision, onNameSaved, onRoleSaved }: { profile: AccountProfile; revision: number; onNameSaved: (name: string) => void; onRoleSaved: (role: 'DONOR' | 'RECEIVER') => void }) {
  const [completed, setCompleted] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [details, setDetails] = useState<Details | null>(null);
  const [profileError, setProfileError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [roleMessage, setRoleMessage] = useState('');
  const capabilities = usePilotCapabilities();
  const roleSwitchEnabled = capabilities.roleSwitch && import.meta.env.VITE_ROLE_SWITCH_ENABLED === 'true';
  async function switchRole() {
    if (!roleSwitchEnabled || (profile.role !== 'DONOR' && profile.role !== 'RECEIVER')) return;
    const next = profile.role === 'DONOR' ? 'RECEIVER' : 'DONOR';
    setSwitching(true); setRoleMessage('');
    try {
      const { data, error } = await getSupabaseClient().rpc('mealshare_switch_public_role', { requested_role: next });
      if (error || data !== next) throw new Error('Role change failed');
      onRoleSaved(next);
      setRoleMessage(`You are now using ${next === 'DONOR' ? 'donor' : 'receiver'} mode.`);
    } catch { setRoleMessage('Could not change role. Please try again later.'); }
    finally { setSwitching(false); }
  }
  useEffect(() => {
    let active = true;
    getSupabaseClient().rpc('mealshare_account_details').then(({ data, error }) => {
      if (!active) return;
      if (error || !data) setProfileError('Could not load profile details.');
      else setDetails(data as Details);
    });
    return () => { active = false; };
  }, []);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!details) return;
    setSaving(true); setProfileError(''); setSaved(false);
    const submitted = { ...details, full_name: details.full_name.trim() };
    try {
      const { error } = await getSupabaseClient().rpc('mealshare_update_account', { details: submitted });
      if (error) throw error;
      onNameSaved(submitted.full_name);
      setSaved(true);
    } catch {
      setProfileError('Could not save your profile. Check the details and try again.');
    } finally {
      setSaving(false);
    }
  }
  useEffect(() => {
    let active = true;
    setCompleted(null); setError('');
    if (profile.role === 'ADMIN') { setCompleted(0); return () => { active = false; }; }
    const request = profile.role === 'RUNNER'
      ? getMyPickups().then(items => items.filter(item => item.pickup_status === 'VERIFIED' || item.pickup_status === 'DELIVERED').length)
      : getMyClaims().then(items => items.filter(item => item.status === 'COMPLETED').length);
    request.then(count => { if (active) setCompleted(count); }).catch(() => { if (active) setError('Could not load your activity.'); });
    return () => { active = false; };
  }, [profile.role, revision]);
  return <section className="py-8" aria-labelledby="account-heading">
    <h1 id="account-heading" className="text-3xl font-bold">Your account</h1>
    {(profile.role === 'DONOR' || profile.role === 'RECEIVER') && <div className="mt-4 rounded-xl border border-ivory-border bg-white p-4"><p className="text-sm">You are using {profile.role === 'DONOR' ? 'donor' : 'receiver'} mode. {roleSwitchEnabled ? 'Switch back anytime to manage your existing activity.' : 'Changing roles is temporarily unavailable.'}</p>{roleSwitchEnabled && <button type="button" disabled={switching} onClick={() => { void switchRole(); }} className="mt-3 rounded-lg bg-basil px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{switching ? 'Switching…' : `Switch to ${profile.role === 'DONOR' ? 'receiver' : 'donor'}`}</button>}{roleMessage && <p role="status" className="mt-2 text-sm">{roleMessage}</p>}</div>}
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <div className="rounded-2xl border border-ivory-border bg-white p-5"><h2 className="font-bold">Profile</h2><p className="mt-1 text-sm text-coffee-light">{profile.role === 'ADMIN' ? 'Administrator' : profile.role === 'RUNNER' ? 'Community courier' : profile.role === 'DONOR' ? 'Food donor' : 'Food receiver'}</p>{profileError && <p role="alert" className="mt-3 text-sm text-paprika">{profileError}</p>}{saved && <p role="status" className="mt-3 text-sm text-basil">Profile saved.</p>}{details && <form onSubmit={save} className="mt-4 space-y-3">{([['full_name','Full name',150],['city','City',100],['organization_name','Organization',150],['phone_number','Phone number',30]] as const).map(([key,label,max]) => <label key={key} className="block text-sm font-semibold">{label}<input className="mt-1 block w-full rounded-lg border border-ivory-border px-3 py-2" value={details[key] ?? ''} maxLength={max} required={key === 'full_name'} onChange={event => { setSaved(false); setDetails({...details,[key]:event.target.value}); }} /></label>)}<button disabled={saving} className="rounded-lg bg-basil px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save profile'}</button></form>}</div>
      {profile.role !== 'ADMIN' && <div className="rounded-2xl border border-ivory-border bg-white p-5"><h2 className="font-bold">Your recent impact</h2>{error ? <p role="alert" className="mt-3 text-sm text-paprika">{error}</p> : completed === null ? <p role="status" className="mt-3 text-sm">Loading activity…</p> : <><p className="mt-3 text-3xl font-bold text-basil">{completed}</p><p className="mt-1 text-sm text-coffee-light">verified {completed === 1 ? 'collection' : 'collections'} in your recent activity</p><p className="mt-2 text-xs text-coffee-light">Based on your most recent {profile.role === 'RUNNER' ? '100 pickups' : '200 requests'}.</p></>}</div>}
    </div>
    {profile.role === 'RECEIVER' && <DiscoveryPreferences />}
  </section>;
}
