import { useEffect, useState, type FormEvent } from 'react';
import { getSupabaseClient } from '../services/supabase.ts';

export function PasswordRecovery({ reset }: { reset: boolean }) {
  const [authorized, setAuthorized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!reset) return;
    const { data } = getSupabaseClient().auth.onAuthStateChange(event => {
      if (event === 'PASSWORD_RECOVERY') setAuthorized(true);
      if (event === 'SIGNED_OUT') setAuthorized(false);
    });
    return () => data.subscription.unsubscribe();
  }, [reset]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = String(new FormData(form).get('value') ?? '');
    setBusy(true); setError('');
    try {
      const auth = getSupabaseClient().auth;
      if (reset) {
        if (!authorized) return;
        const result = await auth.updateUser({ password: value });
        if (result.error) throw result.error;
        form.reset();
        setDone(true);
        await auth.signOut({ scope: 'local' });
      } else {
        const result = await auth.resetPasswordForEmail(value.trim(), {
          redirectTo: window.location.origin + '/?account=reset',
        });
        if (result.error && (result.error.status === 429 || (result.error.status ?? 0) >= 500)) throw result.error;
        setDone(true);
      }
    } catch { setError('The request could not be completed. Please try again later.'); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-md px-5 py-12">
    <h1 className="text-2xl font-bold">{reset ? 'Choose a new password' : 'Recover your account'}</h1>
    {done ? <p role="status" className="my-4">{reset ? 'Your password has been updated.' : 'If an account matches that address, check your email for a recovery link.'}</p>
      : reset && !authorized ? <p className="my-4">Open the latest recovery link from your email, or <a className="underline" href="?account=recover">request a new one</a>.</p>
      : <form className="my-5 space-y-3" onSubmit={submit}>
        <label className="block">{reset ? 'New password' : 'Account email'}<input className="mt-1 block w-full rounded border p-2" name="value" required minLength={reset ? 8 : undefined} type={reset ? 'password' : 'email'} autoComplete={reset ? 'new-password' : 'email'} /></label>
        <button className="rounded bg-basil px-4 py-2 text-white" disabled={busy}>{reset ? 'Save password' : 'Send recovery email'}</button>
      </form>}
    {error && <p role="alert">{error}</p>}<a className="text-sm text-basil underline" href="/">Back to sign in</a>
  </main>;
}
