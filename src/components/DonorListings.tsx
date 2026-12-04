import { useEffect, useState, type FormEvent } from 'react';
import { cancelDonation, getMyDonations, type DonorListing } from '../services/marketplace.ts';
import { getSupabaseClient } from '../services/supabase.ts';
import { formatFoodSafetyDetails, validatePickupWindow } from '../domain/foodSafety.ts';

type ListingEdit = {
  id: string;
  title: string;
  description: string;
  expiry_time: string;
  safety?: {
    food_type: string;
    prepared_at: string | null;
    allergens: string;
    storage_instructions: string;
    pickup_start: string;
    pickup_end: string;
  } | null;
};

const field = 'mt-1 block w-full rounded-lg border border-ivory-border p-2';

function localTime(value: string | null) {
  if (!value) return '';
  const time = new Date(value);
  if (!Number.isFinite(time.getTime())) return '';
  return new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function DonorListings({ revision, onChange }: { revision: number; onChange: () => void }) {
  const [items, setItems] = useState<DonorListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ListingEdit | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    getMyDonations().then(result => { if (active) setItems(result); })
      .catch(() => { if (active) setError('Could not load your listings.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);

  async function cancel(id: string) {
    setBusy(true); setError('');
    try { await cancelDonation(id); setConfirmId(null); onChange(); }
    catch { setError('Could not cancel this listing. Only available listings can be cancelled.'); }
    finally { setBusy(false); }
  }
  async function beginEdit(id: string) {
    setBusy(true); setError('');
    try {
      const { data, error: requestError } = await getSupabaseClient().rpc('mealshare_donation_for_edit', { donation_id: id });
      if (requestError || !data) throw requestError ?? new Error('Listing not found.');
      setEditing({ ...data, id });
    } catch {
      setError('Only available listings without active requests can be edited.');
    } finally {
      setBusy(false);
    }
  }
  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    const fields = new FormData(event.currentTarget);
    const get = (key: string) => String(fields.get(key) ?? '').trim();
    const date = new Date(get('expiry_time'));
    if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) { setError('Choose a future expiry time.'); return; }
    setBusy(true); setError('');
    try {
      const details = { title: get('title'), description: get('description'), expiry_time: date.toISOString() };
      const safety = editing.safety ? getSafetyFields() : {};
      const { error: requestError } = await getSupabaseClient().rpc('mealshare_edit_donation', { donation_id: editing.id, details: { ...details, ...safety } });
      if (requestError) throw new Error('Could not save. Check the details and whether the listing has an active request.');
      setEditing(null);
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the listing.');
    } finally {
      setBusy(false);
    }

    function getSafetyFields() {
      const window = validatePickupWindow(get('pickup_start'), get('pickup_end'), get('expiry_time'));
      const prepared = get('prepared_at');
      const foodType = get('food_type');
      const allergens = get('allergens');
      const storage = get('storage_instructions');
      formatFoodSafetyDetails({
        description: get('description'), foodType, preparedAt: prepared, allergens, storage,
        pickupWindow: `${new Date(window.start).toLocaleString()} – ${new Date(window.end).toLocaleString()}`,
      });
      return {
        food_type: foodType, prepared_at: prepared ? new Date(prepared).toISOString() : null,
        allergens, storage_instructions: storage, pickup_start: window.start, pickup_end: window.end,
        time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      };
    }
  }

  return <section className="mt-8" aria-labelledby="donor-listings-heading">
    <h2 id="donor-listings-heading" className="text-xl font-bold">Your listings</h2>
    {error && <p role="alert" className="mt-2 text-sm text-paprika">{error}</p>}
    {loading ? <p role="status" className="mt-2 text-sm">Loading your listings…</p> : items.length === 0 ? <p className="mt-2 text-sm text-coffee-light">You have not shared food yet.</p> : <ul className="mt-3 space-y-2">{items.map(item => <li key={item.id} className="rounded-xl border border-ivory-border p-3">
      <h3 className="font-semibold">{item.title}</h3><p className="text-sm">Status: {item.status.toLowerCase().replaceAll('_', ' ')}</p>
      {item.expiry_time && <p className="text-sm text-coffee-light">Available until {new Date(item.expiry_time).toLocaleString()}</p>}
      {item.status === 'AVAILABLE' && (editing?.id === item.id ? <form key={item.id} onSubmit={saveEdit} className="mt-3 space-y-2">
        <label className="block text-sm font-semibold">Title<input name="title" required maxLength={160} defaultValue={editing.title} className={field} /></label>
        <label className="block text-sm font-semibold">Food details<textarea name="description" required maxLength={5000} defaultValue={editing.description} className={field} /></label>
        {editing.safety && <fieldset className="space-y-2 rounded-lg border border-ivory-border p-3">
          <legend className="px-1 text-sm font-semibold">Food safety and pickup</legend>
          <label className="block text-sm font-semibold">Food type<select name="food_type" required defaultValue={editing.safety.food_type} className={field}>
            <option value="Prepared">Prepared food</option><option value="Packaged">Packaged food</option><option>Fresh produce</option><option>Other</option>
          </select></label>
          <label className="block text-sm font-semibold">Prepared at (if known)<input type="datetime-local" name="prepared_at" defaultValue={localTime(editing.safety.prepared_at)} className={field} /></label>
          <label className="block text-sm font-semibold">Ingredients and allergens<textarea name="allergens" required maxLength={1000} defaultValue={editing.safety.allergens} className={field} /></label>
          <label className="block text-sm font-semibold">Storage instructions<input name="storage_instructions" required maxLength={500} defaultValue={editing.safety.storage_instructions} className={field} /></label>
          <label className="block text-sm font-semibold">Pickup starts<input type="datetime-local" name="pickup_start" required defaultValue={localTime(editing.safety.pickup_start)} className={field} /></label>
          <label className="block text-sm font-semibold">Pickup ends<input type="datetime-local" name="pickup_end" required defaultValue={localTime(editing.safety.pickup_end)} className={field} /></label>
        </fieldset>}
        <label className="block text-sm font-semibold">Do not use after<input type="datetime-local" name="expiry_time" required defaultValue={localTime(editing.expiry_time)} className={field} /></label>
        <button disabled={busy} className="rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Save changes</button>
        <button type="button" disabled={busy} onClick={() => setEditing(null)} className="ml-3 text-sm underline">Cancel</button>
      </form> : <button type="button" disabled={busy} onClick={() => { void beginEdit(item.id); }} className="mt-2 block text-sm font-semibold text-basil underline">Edit listing</button>)}
      {item.status === 'AVAILABLE' && (confirmId === item.id ? <div className="mt-2"><p className="text-sm">Cancel this listing and reject pending requests?</p><div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={() => { void cancel(item.id); }} className="rounded-lg bg-paprika px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Confirm cancellation</button><button type="button" disabled={busy} onClick={() => setConfirmId(null)} className="rounded-lg border border-ivory-border px-3 py-2 text-sm">Keep listing</button></div></div> : <button type="button" onClick={() => setConfirmId(item.id)} className="mt-2 text-sm font-semibold text-paprika underline">Cancel listing</button>)}
    </li>)}</ul>}
  </section>;
}
