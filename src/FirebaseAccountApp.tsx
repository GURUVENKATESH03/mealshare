import { useEffect, useState, type FormEvent } from 'react';
import { HeartHandshake } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AccountProfile, PublicRole } from './services/auth.ts';
import { getFirebaseAuth, signInWithFirebaseGoogle, signOutFirebase } from './services/firebaseAuth.ts';
import { resolveFirebaseAccount } from './services/firebaseAccount.ts';
import { AccountHome } from './components/AccountHome.tsx';
import { accountConnectionError, googleSignInError, loginErrorDetails } from './services/loginErrors.ts';
import { actionToast } from './services/actionToasts.ts';

export default function FirebaseAccountApp() {
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<PublicRole | ''>('');
  const [needsProfile, setNeedsProfile] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function connectionFailed(cause: unknown) {
    console.error('FoodSaver account connection failed', loginErrorDetails(cause));
    setError(accountConnectionError(cause));
  }

  async function resolve(current: User) {
    if (!current.email || !current.emailVerified) throw new Error('A verified Google email address is required.');
    const account = await resolveFirebaseAccount(null);
    if (account && !account.requires_role) { setProfile(account); setNeedsProfile(false); }
    else { setName(account?.full_name || current.displayName || ''); setNeedsProfile(true); }
  }

  useEffect(() => {
    let active = true;
    void (async () => {
      let current: User | null = null;
      try {
        const auth = getFirebaseAuth();
        await auth.authStateReady();
        current = auth.currentUser;
        if (active && current) { setUser(current); await resolve(current); }
      } catch (cause) {
        if (active) {
          if (current) connectionFailed(cause);
          else { console.error('FoodSaver session initialization failed', loginErrorDetails(cause)); setError('Could not start sign-in. Please reload and try again.'); }
        }
      }
      finally { if (active) setInitializing(false); }
    })();
    return () => { active = false; };
  }, []);

  async function signIn() {
    setBusy(true); setError('');
    try {
      let current: User;
      try { current = await signInWithFirebaseGoogle(); }
      catch (cause) {
        console.error('FoodSaver Google sign-in failed', loginErrorDetails(cause));
        setError(googleSignInError(cause));
        actionToast.error(googleSignInError(cause));
        return;
      }
      setUser(current);
      try { await resolve(current); actionToast.success('Google sign-in successful.'); }
      catch (cause) { connectionFailed(cause); actionToast.error(accountConnectionError(cause)); }
    } finally { setBusy(false); }
  }

  async function finishProfile(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (!role) throw new Error('Choose how you want to participate.');
      const account = await resolveFirebaseAccount({ name, role });
      if (!account || account.requires_role) throw new Error('Your profile is not ready.');
      setProfile(account); setNeedsProfile(false);
      actionToast.success('Your profile is ready. Welcome to FoodSaver!');
    } catch (err) {
      console.error('FoodSaver profile setup failed', loginErrorDetails(err));
      setError('Could not save your profile. Please check your details and try again.');
      actionToast.error('Could not save your profile. Please try again.');
    } finally { setBusy(false); }
  }

  async function retryConnection() {
    if (!user || busy) return;
    setBusy(true);
    setError('');
    try { await resolve(user); actionToast.success('Your account is connected.'); }
    catch (cause) { connectionFailed(cause); actionToast.error(accountConnectionError(cause)); }
    finally { setBusy(false); }
  }

  async function signOut() {
    setBusy(true); setError('');
    try { await signOutFirebase(); setProfile(null); setUser(null); setRole(''); setNeedsProfile(false); actionToast.clear(); actionToast.success('You have signed out.'); }
    catch { setError('Could not sign out. Please try again.'); actionToast.error('Could not sign out. Please try again.'); }
    finally { setBusy(false); }
  }

  if (profile) return <AccountHome profile={profile} busy={busy} signOutError={error}
    onNameSaved={full_name => setProfile(current => current && { ...current, full_name })}
    onRoleSaved={role => setProfile(current => current && { ...current, role })}
    onSignOut={() => { void signOut(); }} />;

  const inputClass = 'mt-1 w-full rounded-xl border border-ivory-border bg-white px-3 py-2 text-coffee-dark focus:outline-2 focus:outline-offset-2 focus:outline-basil';
  return <main className="app-shell min-h-[100dvh] bg-ivory px-4 py-10 sm:py-16"><div className="mx-auto max-w-md">
    <div className="mb-7 flex items-center gap-3 text-basil"><HeartHandshake aria-hidden="true" className="h-8 w-8" /><span className="font-display text-2xl font-bold">FoodSaver</span></div>
    <section className="rounded-2xl border border-ivory-border bg-white p-6 sm:p-8">
      {error && <p role="alert" className="mb-4 rounded-xl bg-paprika-light p-3 text-sm text-paprika">{error}</p>}
      {initializing ? <p role="status" className="text-sm text-coffee-light">Checking your session…</p>
        : needsProfile ? <><h1 className="text-2xl font-bold">Complete your profile</h1><p className="mt-2 text-sm text-coffee-light">Choose how you want to participate in FoodSaver.</p>
          <form onSubmit={finishProfile} className="mt-6 space-y-4"><div><label htmlFor="firebase-name" className="font-semibold">Full name</label><input id="firebase-name" className={inputClass} value={name} onChange={event => setName(event.target.value)} autoComplete="name" required /></div>
          <div><label htmlFor="firebase-role" className="font-semibold">I want to</label><select id="firebase-role" className={inputClass} value={role} required onChange={event => setRole(event.target.value as PublicRole | '')}><option value="" disabled>Choose a role</option><option value="RECEIVER">Receive food</option><option value="DONOR">Donate food</option><option value="RUNNER">Help as a community courier</option></select></div>
          <button disabled={busy} className="w-full rounded-xl bg-basil px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Please wait…' : 'Continue'}</button></form><button type="button" onClick={() => { void signOut(); }} disabled={busy} className="mt-5 text-sm font-semibold text-basil underline">Use a different account</button></>
        : <><h1 className="text-2xl font-bold">{user ? 'Connect your account' : 'Sign in'}</h1><p className="mt-2 text-sm text-coffee-light">{user ? 'Your Google sign-in is complete. Connect to FoodSaver to continue.' : 'Connect with your community to share surplus food.'}</p>
          {user ? <><button type="button" onClick={() => { void retryConnection(); }} disabled={busy} className="mt-6 w-full rounded-xl bg-basil px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Please wait…' : 'Retry account connection'}</button><button type="button" onClick={() => { void signOut(); }} disabled={busy} className="mt-4 text-sm font-semibold text-basil underline">Use a different account</button></>
            : <button type="button" onClick={() => { void signIn(); }} disabled={busy} className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl border border-ivory-border bg-white px-4 py-3 font-semibold text-coffee-dark hover:bg-ivory disabled:opacity-50"><span aria-hidden="true" className="font-bold text-[#4285F4]">G</span>{busy ? 'Please wait…' : 'Continue with Google'}</button>}
        </>}
    </section>
  </div></main>;
}
