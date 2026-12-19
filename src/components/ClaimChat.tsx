import { SafetyContact } from './SafetyContact.tsx';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { getSupabaseClient } from '../services/supabase.ts';
import { useLiveUpdates } from '../services/liveUpdates.ts';

import { ModalShell } from './ModalShell.tsx';

interface ChatMessage { id: string; sender_name: string | null; text: string; created_at: string | null; mine: boolean }

export function ClaimChat({ claimId, title, onClose }: { claimId: string; title: string; onClose: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const { revision: liveRevision } = useLiveUpdates(['messages']);
  const lastRead = useRef('');
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    const load = async () => {
      try {
        const { data, error: requestError } = await getSupabaseClient().rpc('mealshare_claim_messages', { claim_id: claimId });
        if (requestError || !Array.isArray(data)) throw requestError ?? new Error('Invalid messages response');
        if (active) {
          setMessages(data as ChatMessage[]);
          const latest = (data as ChatMessage[]).reduce((id, message) => BigInt(message.id) > BigInt(id) ? message.id : id, '0');
          const marker = `${claimId}:${latest}`;
          if (latest !== '0' && marker !== lastRead.current && document.visibilityState !== 'hidden') {
            const { error: readError } = await getSupabaseClient().rpc('mealshare_mark_chat_read', { claim_value: claimId, last_message_value: latest });
            if (!readError) lastRead.current = marker;
          }
        }
      } catch { if (active) setError('Could not load messages.'); }
      finally { if (active) setLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [claimId, revision, liveRevision]);
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'nearest' }); }, [messages]);

  async function send(event?: FormEvent<HTMLFormElement>, quickReply?: string) {
    event?.preventDefault();
    const text = (quickReply ?? draft).trim();
    if (!text) return;
    setBusy(true); setError('');
    try {
      const { error: requestError } = await getSupabaseClient().rpc('mealshare_send_claim_message', { claim_id: claimId, message_text: text });
      if (requestError) throw requestError;
      if (!quickReply) setDraft(''); setRevision(value => value + 1);
    } catch { setError('Could not send the message.'); }
    finally { setBusy(false); }
  }

  return <ModalShell onClose={onClose} labelledBy="coordination-title"><section className="flex h-[min(580px,85vh)] flex-col p-4" aria-label={`Messages about ${title}`}>
    <div className="flex items-center justify-between gap-3"><h2 id="coordination-title" className="font-bold">Coordination Messages</h2><div className="flex gap-3"><button type="button" onClick={() => setRevision(value => value + 1)} className="text-sm text-basil underline">Refresh</button><button type="button" onClick={onClose} className="text-sm text-coffee-light underline">Close</button></div></div>
    <p className="my-4 rounded-xl border border-ivory-border bg-ivory p-3 text-center text-xs">Listing: <strong>{title}</strong></p>
    {error && <p role="alert" className="mt-2 text-sm text-paprika">{error}</p>}
    {loading ? <p role="status" className="mt-2 text-sm">Loading messages…</p> : messages.length === 0 ? <p className="mt-2 text-sm text-coffee-light">No messages yet.</p> : <ul className="flex-1 space-y-3 overflow-y-auto">{messages.map(message => <li key={message.id} className={message.mine ? "ml-auto w-fit max-w-[75%] rounded-2xl bg-basil px-4 py-2 text-white" : "w-fit max-w-[75%] rounded-2xl bg-ivory px-4 py-2"}><p className="text-xs font-semibold">{message.mine ? 'You' : message.sender_name || 'Participant'}</p><p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>{!message.mine && <SafetyContact claimId={claimId} messageId={message.id} />}</li>)}</ul>}
    <div ref={bottom} />
    <div className="mt-auto flex flex-wrap gap-2 py-3" aria-label="Quick replies">{["I'm 5 mins away", 'Where should I park?', 'Running slightly late'].map(reply => <button key={reply} type="button" disabled={busy} onClick={() => { void send(undefined, reply); }} className="min-h-11 rounded-full border border-ivory-border px-3 py-2 text-xs font-semibold text-basil disabled:opacity-50">{reply}</button>)}</div>
    <form onSubmit={send} className="flex items-end gap-3 border-t border-ivory-border pt-3"><label className="flex-1 text-sm font-semibold"><span className="sr-only">Message</span><input placeholder="Type a coordination message..." required maxLength={2000} value={draft} onChange={event => setDraft(event.target.value)} className="mt-1 block w-full rounded-lg border border-ivory-border bg-white p-2" /></label><button disabled={busy} className="mt-2 rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Sending…' : 'Send'}</button></form>
  </section></ModalShell>;
}
