import { useState, type FormEvent } from 'react';
import { reportRequestIncident } from '../services/marketplace.ts';

export function RequestIncident({ claimId }: { claimId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFeedback('');
    try {
      await reportRequestIncident(claimId, reason);
      setReason('');
      setOpen(false);
      setFeedback('Report submitted for review.');
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Could not submit the report. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="mt-2 text-sm">
    {feedback && <p role={open ? 'alert' : 'status'} className={open ? 'text-paprika' : 'text-basil'}>{feedback}</p>}
    {open ? <form onSubmit={submit} className="mt-2 space-y-2">
      <label className="block">Describe what happened
        <textarea value={reason} onChange={event => setReason(event.target.value)} minLength={10} maxLength={250} required className="mt-1 block w-full rounded-lg border border-ivory-border p-2" />
      </label>
      <p className="text-coffee-light">Avoid sharing medical or contact details in the report.</p>
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} className="rounded-lg bg-basil px-3 py-2 font-semibold text-white disabled:opacity-50">Submit report</button>
        <button type="button" disabled={busy} onClick={() => { setOpen(false); setReason(''); setFeedback(''); }} className="underline">Cancel</button>
      </div>
    </form> : <button type="button" onClick={() => { setFeedback(''); setOpen(true); }} className="font-semibold text-paprika underline">Report an issue</button>}
  </div>;
}
