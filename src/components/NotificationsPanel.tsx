import { useEffect, useState } from 'react';
import { getSupabaseClient } from '../services/supabase.ts';

interface Notification { id: string; title: string; message: string; is_read: boolean; created_at: string | null }

export function NotificationsPanel({ revision }: { revision: number }) {
  const [items, setItems] = useState<Notification[]>([]);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    void (async () => {
      try {
        const { data, error: requestError } = await getSupabaseClient().rpc('mealshare_my_notifications');
        if (requestError || !Array.isArray(data)) throw requestError ?? new Error('Invalid notifications response');
        if (active) setItems(data as Notification[]);
      } catch { if (active) setError('Could not load notifications.'); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [revision, refresh]);
  useEffect(() => {
    const timer = window.setInterval(() => setRefresh(value => value + 1), 30000);
    return () => window.clearInterval(timer);
  }, []);
  async function markRead(id: string) {
    setBusy(id); setError('');
    try {
      const { error: requestError } = await getSupabaseClient().rpc('mealshare_mark_notification_read', { notification_id: id });
      if (requestError) throw requestError;
      setRefresh(value => value + 1);
    } catch { setError('Could not update the notification.'); }
    finally { setBusy(null); }
  }
  return <section className="mt-8" aria-labelledby="notifications-heading">
    <div className="flex items-center justify-between"><h2 id="notifications-heading" className="text-xl font-bold">Notifications</h2><button type="button" onClick={() => setRefresh(value => value + 1)} disabled={loading} className="text-sm font-semibold text-basil underline disabled:opacity-50">Refresh</button></div>
    {error && <p role="alert" className="mt-2 text-sm text-paprika">{error}</p>}
    {loading ? <p role="status" className="mt-2 text-sm">Loading notifications…</p> : items.length === 0 ? <p className="mt-2 text-sm text-coffee-light">No notifications yet.</p> : <ul className="mt-2 space-y-2">{items.map(item => <li key={item.id} className="rounded-xl border border-ivory-border p-3"><p className="font-semibold">{item.title}{!item.is_read && <span className="ml-2 text-xs text-basil">New</span>}</p><p className="text-sm">{item.message}</p>{item.created_at && <p className="mt-1 text-xs text-coffee-light">{new Date(item.created_at).toLocaleString()}</p>}{!item.is_read && <button type="button" disabled={busy !== null} onClick={() => { void markRead(item.id); }} className="mt-2 text-sm font-semibold text-basil underline disabled:opacity-50">Mark as read</button>}</li>)}</ul>}
  </section>;
}
