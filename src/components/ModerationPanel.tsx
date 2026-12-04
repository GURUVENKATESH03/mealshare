import { useEffect, useState } from 'react';
import { getSupabaseClient } from '../services/supabase.ts';
type Report = { id: string; title: string; reason: string; status: string; created_at: string | null };
export function ModerationPanel() {
  const [items, setItems] = useState<Report[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    getSupabaseClient().rpc('mealshare_moderation_reports').then(({ data, error }) => {
      if (!active) return;
      if (error || !Array.isArray(data)) setError('Could not load reports.'); else setItems(data);
      setLoading(false);
    });
    return () => { active = false; };
  }, [revision]);
  async function resolve(id: string) {
    setBusy(id); setError('');
    const { error } = await getSupabaseClient().rpc('mealshare_resolve_report', { report_id: id });
    if (error) setError('Could not resolve this report.'); else setRevision(value => value + 1);
    setBusy(null);
  }
  async function remove(id: string) {
    setBusy(id); setError('');
    const { error } = await getSupabaseClient().rpc('mealshare_remove_reported_listing', { report_id: id });
    if (error) setError('Could not remove the listing. It may no longer be eligible for removal.'); else { setConfirmId(null); setRevision(value => value + 1); }
    setBusy(null);
  }
  return <section className="py-8"><h1 className="text-3xl font-bold">Safety reports</h1><p className="mt-2 text-sm text-coffee-light">Review reports about food listings and mark them resolved after taking action.</p>{error && <p role="alert" className="mt-4 text-paprika">{error}</p>}{loading ? <p role="status" className="mt-4">Loading reports…</p> : !error && items.length === 0 ? <p className="mt-4 text-coffee-light">No reports yet.</p> : <ul className="mt-4 space-y-3">{items.map(item => <li key={item.id} className="rounded-xl border border-ivory-border bg-white p-4"><h2 className="font-bold">{item.title}</h2><p className="mt-2 whitespace-pre-wrap text-sm">{item.reason}</p><p className="mt-2 text-xs text-coffee-light">{item.status}{item.created_at && ` · ${new Date(item.created_at).toLocaleString()}`}</p>{item.status === 'OPEN' && <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy !== null} onClick={() => { void resolve(item.id); }} className="rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Mark resolved</button>{confirmId === item.id ? <><span className="self-center text-sm">Remove this listing and close any outstanding requests or pickups?</span><button type="button" disabled={busy !== null} onClick={() => { void remove(item.id); }} className="rounded-lg bg-paprika px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Confirm removal</button><button type="button" onClick={() => setConfirmId(null)} className="px-3 py-2 text-sm underline">Keep listing</button></> : <button type="button" onClick={() => setConfirmId(item.id)} className="rounded-lg border border-paprika px-3 py-2 text-sm font-semibold text-paprika">Remove listing</button>}</div>}</li>)}</ul>}</section>;
}
