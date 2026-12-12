import { useEffect, useState, type FormEvent } from 'react';
import { HeartHandshake } from 'lucide-react';
import { createAuthService, type AccountProfile, type PublicRole } from './services/auth.ts';
import { AccountHome } from './components/AccountHome.tsx';
import { isGoogleSignInEnabled } from './services/googleAuth.ts';
import { actionToast } from './services/actionToasts.ts';

type Mode = 'signin' | 'signup';

export default function AccountApp() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<PublicRole | ''>('');
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [needsProfile, setNeedsProfile] = useState(false);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const auth = createAuthService();
        const user = await auth.getSessionUser();
        if (!user || !active) return;
        const existing = await auth.getProfile();
        if (!active) return;
        if (existing) { setProfile(existing); return; }
        const metadata = user.user_metadata;
        const fullName = typeof metadata?.full_name === 'string' ? metadata.full_name : '';
        const requestedRole = metadata?.requested_role;
        if (user.app_metadata?.provider === 'email' && fullName && ['DONOR', 'RECEIVER', 'RUNNER'].includes(requestedRole)) {
          const created = await auth.ensureProfile(fullName, requestedRole as PublicRole);
          if (active) setProfile(created);
        } else {
          setName(fullName);
          setNeedsProfile(true);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Could not restore your session.');
      } finally {
        if (active) setInitializing(false);
      }
    }
    void restoreSession();
    return () => { active = false; };
  }, []);

  async function signInWithGoogle() {
    setBusy(true); setError(''); setMessage('');
    try {
      const enabled = await isGoogleSignInEnabled(import.meta.env.VITE_SUPABASE_URL ?? '', import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '');
      if (!enabled) throw new Error('Google sign-in is still being set up. Please try again later.');
      await createAuthService().signInWithGoogle(`${window.location.origin}/`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Google sign-in. Please try again.');
      actionToast.error('Could not start Google sign-in. Please try again.');
    } finally { setBusy(false); }
  }

  async function finishProfile(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (!role) throw new Error('Choose how you want to participate.');
      const created = await createAuthService().ensureProfile(name, role);
      setProfile(created); setNeedsProfile(false);
      actionToast.success('Your profile is ready. Welcome to FoodSaver!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create your profile. Please try again.');
      actionToast.error('Could not save your profile. Please try again.');
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const auth = createAuthService();
      if (mode === 'signup') {
        if (!role) throw new Error('Choose how you want to participate.');
        const result = await auth.signUp({ email, password, fullName: name, role });
        setPassword('');
        if (!result.session) {
          setMessage('Check your email to confirm your account, then return here and sign in.');
          actionToast.success('Check your email to confirm your account.');
          setMode('signin');
          return;
        }
        setProfile(await auth.ensureProfile(name, role));
      } else {
        const result = await auth.signIn(email, password);
        setPassword('');
        const existing = await auth.getProfile();
        if (existing) { setProfile(existing); actionToast.success('You have signed in successfully.'); return; }
        const metadata = result.user?.user_metadata;
        const requestedRole = metadata?.requested_role;
        const fullName = metadata?.full_name;
        if (typeof fullName !== 'string' || !['DONOR', 'RECEIVER', 'RUNNER'].includes(requestedRole)) {
          throw new Error('This account needs a profile migration before it can sign in.');
        }
        setProfile(await auth.ensureProfile(fullName, requestedRole as PublicRole));
      }
      actionToast.success('Your account is ready. Welcome to FoodSaver!');
    } catch (err) {
      actionToast.error(mode === 'signup' ? 'Could not create your account. Please check the form.' : 'Could not sign in. Please check your details and try again.');
      setPassword('');
      // An authenticated session must not remain active when profile setup fails.
      try { await createAuthService().signOut(); } catch { /* keep the original error */ }
      const authError = err as { code?: string; status?: number; message?: string } | null;
      if (authError?.code === 'over_email_send_rate_limit' || (authError?.status === 429 && authError?.message?.toLowerCase().includes('email'))) {
        setError('The email sending limit has been reached. Please wait before trying again.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not complete the request. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setError('');
    try {
      await createAuthService().signOut();
      setProfile(null);
      setNeedsProfile(false);
      setMessage('You have signed out.');
      actionToast.clear(); actionToast.success('You have signed out.');
    } catch {
      setError('Could not sign out. Please try again.');
      actionToast.error('Could not sign out. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const inputClass = 'mt-1 w-full rounded-xl border border-ivory-border bg-white px-3 py-2 text-coffee-dark focus:outline-2 focus:outline-offset-2 focus:outline-basil';

  if (profile) return <AccountHome profile={profile} busy={busy} signOutError={error}
    onNameSaved={full_name => setProfile(current => current && { ...current, full_name })}
    onRoleSaved={role => setProfile(current => current && { ...current, role })}
    onSignOut={() => { void signOut(); }} />;

  return (
    <main className="app-shell min-h-[100dvh] bg-ivory px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-md">
        <div className="mb-7 flex items-center gap-3 text-basil">
          <HeartHandshake aria-hidden="true" className="h-8 w-8" />
          <span className="font-display text-2xl font-bold">FoodSaver</span>
        </div>
        <section className="rounded-2xl border border-ivory-border bg-white p-6 sm:p-8">
          {initializing ? <p role="status" className="text-sm text-coffee-light">Checking your session…</p> : needsProfile ? (
            <>
              <h1 className="text-2xl font-bold text-coffee-dark">Complete your profile</h1>
              <p className="mt-2 text-sm text-coffee-light">Choose how you would like to participate in FoodSaver.</p>
              {error && <p role="alert" className="mt-4 rounded-xl bg-paprika-light p-3 text-sm text-paprika">{error}</p>}
              <form onSubmit={finishProfile} className="mt-6 space-y-4">
                <div><label htmlFor="profile-name" className="font-semibold">Full name</label><input id="profile-name" className={inputClass} value={name} onChange={e => setName(e.target.value)} autoComplete="name" required /></div>
                <div><label htmlFor="profile-role" className="font-semibold">I want to</label><select id="profile-role" className={inputClass} value={role} required onChange={e => setRole(e.target.value as PublicRole | '')}><option value="" disabled>Choose a role</option><option value="RECEIVER">Receive food</option><option value="DONOR">Donate food</option><option value="RUNNER">Help as a community courier</option></select></div>
                <button type="submit" disabled={busy} className="w-full rounded-xl bg-basil px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Please wait…' : 'Continue'}</button>
              </form>
              <button type="button" onClick={signOut} disabled={busy} className="mt-5 text-sm font-semibold text-basil underline">Use a different account</button>
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-coffee-dark">{mode === 'signin' ? 'Sign in' : 'Create an account'}</h1>
              <p className="mt-2 text-sm text-coffee-light">Connect with your community to share surplus food.</p>
              {message && <p role="status" className="mt-4 rounded-xl bg-basil-light p-3 text-sm text-basil">{message}</p>}
              {error && <p role="alert" className="mt-4 rounded-xl bg-paprika-light p-3 text-sm text-paprika">{error}</p>}
              <button type="button" onClick={() => { void signInWithGoogle(); }} disabled={busy} className="mt-6 flex w-full items-center justify-center gap-3 rounded-xl border border-ivory-border bg-white px-4 py-3 font-semibold text-coffee-dark hover:bg-ivory disabled:opacity-50"><span aria-hidden="true" className="font-bold text-[#4285F4]">G</span>Continue with Google</button>
              <div className="mt-5 flex items-center gap-3 text-xs text-coffee-muted"><span className="h-px flex-1 bg-ivory-border" /><span>or use email</span><span className="h-px flex-1 bg-ivory-border" /></div>
              <form onSubmit={submit} className="mt-6 space-y-4">
                {mode === 'signup' && <>
                  <div><label htmlFor="account-name" className="font-semibold">Full name</label><input id="account-name" className={inputClass} value={name} onChange={e => setName(e.target.value)} autoComplete="name" required /></div>
                  <div><label htmlFor="account-role" className="font-semibold">I want to</label><select id="account-role" className={inputClass} value={role} required onChange={e => setRole(e.target.value as PublicRole | '')}><option value="" disabled>Choose a role</option><option value="RECEIVER">Receive food</option><option value="DONOR">Donate food</option><option value="RUNNER">Help as a community courier</option></select></div>
                </>}
                <div><label htmlFor="account-email" className="font-semibold">Email</label><input id="account-email" type="email" className={inputClass} value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></div>
                <div><label htmlFor="account-password" className="font-semibold">Password</label><input id="account-password" type="password" className={inputClass} value={password} onChange={e => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required /></div>
                <button type="submit" disabled={busy} className="w-full rounded-xl bg-basil px-4 py-3 font-semibold text-white hover:bg-basil-hover disabled:opacity-50">{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}</button>
              </form>
              <button type="button" className="mt-5 text-sm font-semibold text-basil underline underline-offset-4" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); setMessage(''); setPassword(''); }}>
                {mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
              </button>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
