import { useEffect, useState } from 'react';
import { getInbox, type ConversationSummary } from '../services/inbox.ts';
import { useLiveUpdates } from '../services/liveUpdates.ts';
import { ClaimChat } from './ClaimChat.tsx';

export function MessagesInbox() {
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [selected, setSelected] = useState<ConversationSummary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const { revision } = useLiveUpdates(['messages', 'activity']);
  useEffect(() => {
    let active = true;
    getInbox().then(result => { if (active) { setItems(result); setError(''); } }).catch(() => { if (active) setError('Could not load your conversations.'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);
  return <section className="mt-6" aria-label="Conversation inbox">
    {error && <p role="alert" className="text-sm text-paprika">{error}</p>}
    {loading ? <p role="status">Loading conversations…</p> : !items.length ? <p className="rounded-xl border border-ivory-border bg-white p-5 text-coffee-light">No conversations yet. Request food or accept a courier job to start coordinating.</p> : <ul className="divide-y divide-ivory-border overflow-hidden rounded-xl border border-ivory-border bg-white">{items.map(item => <li key={item.claim_id}>
      <button type="button" onClick={() => setSelected(item)} className="w-full p-4 text-left hover:bg-ivory focus-visible:outline-2 focus-visible:outline-basil">
        <span className="flex flex-wrap items-center justify-between gap-2"><span className="font-bold">{item.participant_name}</span>{item.last_message_at && <time className="text-xs text-coffee-light" dateTime={item.last_message_at}>{new Date(item.last_message_at).toLocaleString()}</time>}</span>
        <span className="mt-1 block text-sm font-semibold">{item.title}</span><span className="mt-1 block truncate text-sm text-coffee-light">{item.last_message || 'Start a conversation about this pickup'}</span>
        {item.unread_count > 0 && <span className="mt-2 inline-block rounded bg-basil px-2 py-1 text-xs font-bold text-white">{item.unread_count} unread</span>}
      </button>
    </li>)}</ul>}
    {selected && <ClaimChat key={selected.claim_id} claimId={selected.claim_id} title={selected.title} onClose={() => setSelected(null)} />}
  </section>;
}
