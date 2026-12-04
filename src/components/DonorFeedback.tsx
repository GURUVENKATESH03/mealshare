import { useEffect, useState } from 'react';
import { getSupabaseClient } from '../services/supabase.ts';
type Feedback = { id: string; title: string; rating: number; review: string | null; created_at: string | null };
export function DonorFeedback({ revision }: { revision: number }) {
  const [items, setItems] = useState<Feedback[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    getSupabaseClient().rpc('mealshare_donor_feedback').then(({ data, error }) => {
      if (!active) return;
      if (error || !Array.isArray(data)) setError('Could not load feedback.'); else setItems(data);
      setLoading(false);
    });
    return () => { active = false; };
  }, [revision]);
  return <section className="mt-8"><h2 className="text-xl font-bold">Feedback</h2>{error ? <p role="alert" className="mt-2 text-sm text-paprika">{error}</p> : loading ? <p role="status" className="mt-2 text-sm">Loading feedback…</p> : items.length === 0 ? <p className="mt-2 text-sm text-coffee-light">No feedback yet.</p> : <ul className="mt-3 space-y-2">{items.map(item => <li key={item.id} className="rounded-xl border border-ivory-border bg-white p-4"><h3 className="font-semibold">{item.title}</h3><p className="mt-1 text-sm">{item.rating} out of 5</p>{item.review && <p className="mt-2 whitespace-pre-wrap text-sm">{item.review}</p>}</li>)}</ul>}</section>;
}
