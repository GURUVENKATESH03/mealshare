import { usePilotCapabilities } from '../services/pilotCapabilities.ts';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createDonation, getCategories, type FoodCategory } from '../services/marketplace.ts';
import { formatFoodSafetyDetails, validatePickupWindow } from '../domain/foodSafety.ts';
import { parseCoordinates } from '../services/location.ts';

export function DonationForm({ onCreated }: { onCreated: () => void }) {
  const { publishing } = usePilotCapabilities();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [categories, setCategories] = useState<FoodCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoryAttempt, setCategoryAttempt] = useState(0);
  const [categoryError, setCategoryError] = useState('');
  const latitude = useRef<HTMLInputElement>(null);
  const longitude = useRef<HTMLInputElement>(null);
  const [locating, setLocating] = useState(false);
  const locationRequest = useRef(0);
  const input = 'mt-1 w-full rounded-xl border border-ivory-border bg-white px-3 py-2 focus:outline-2 focus:outline-basil';

  useEffect(() => {
    let active = true;
    setCategoriesLoading(true);
    setCategoryError('');
    getCategories().then(result => {
      if (!active) return;
      setCategories(result);
      if (result.length === 0) setCategoryError('No food categories are available.');
    }).catch(() => {
      if (active) setCategoryError('Could not load food categories.');
    }).finally(() => { if (active) setCategoriesLoading(false); });
    return () => { active = false; };
  }, [categoryAttempt]);
  useEffect(() => () => { locationRequest.current++; }, []);

  function useMyLocation() {
    if (!window.isSecureContext) { setError('Location requires HTTPS or localhost. Enter coordinates manually.'); return; }
    if (!navigator.geolocation) { setError('Location is not supported by this browser.'); return; }
    setLocating(true); setError('');
    const request = ++locationRequest.current;
    const timer = window.setTimeout(() => { if (locationRequest.current === request) { locationRequest.current++; setLocating(false); setError('Finding your location timed out. You can enter coordinates manually.'); } }, 20000);
    const finish = () => { window.clearTimeout(timer); if (locationRequest.current !== request) return false; locationRequest.current++; setLocating(false); return true; };
    try { navigator.geolocation.getCurrentPosition(position => {
      if (!finish()) return;
      const coordinates = parseCoordinates(String(position.coords.latitude), String(position.coords.longitude));
      if (!coordinates) { setError('Your device returned invalid coordinates. Enter them manually.'); return; }
      if (latitude.current) latitude.current.value = String(coordinates.latitude);
      if (longitude.current) longitude.current.value = String(coordinates.longitude);
    }, error => { if (!finish()) return; setError(error.code === 1 ? 'Location permission was denied. You can enter coordinates manually.' : error.code === 3 ? 'Finding your location timed out. You can enter coordinates manually.' : 'Location was unavailable. You can enter coordinates manually.'); }, { timeout: 15000 }); }
    catch { if (finish()) setError('Your browser could not start location. Enter coordinates manually.'); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!publishing) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const get = (name: string) => String(fields.get(name) ?? '').trim();
    setError(''); setMessage(''); setBusy(true);
    try {
      const date = new Date(get('expiry_time'));
      if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) throw new Error('Choose a future expiry time.');
      const window = validatePickupWindow(get('pickup_start'), get('pickup_end'), get('expiry_time'));
      const prepared = get('prepared_at');
      const coordinates = parseCoordinates(get('latitude'), get('longitude'));
      if (!coordinates) throw new Error('Enter valid pickup coordinates.');
      const description = formatFoodSafetyDetails({ description: get('description'), foodType: get('food_type'), preparedAt: prepared, allergens: get('ingredients'), storage: get('storage'), pickupWindow: `${new Date(window.start).toLocaleString()} – ${new Date(window.end).toLocaleString()}` });
      await createDonation({ vegetarian: get('vegetarian') === '' ? null : get('vegetarian') === 'true', nut_free: get('nut_free') === '' ? null : get('nut_free') === 'true', title: get('title'), category_id: get('category_id'), description, base_description: get('description'), quantity: Number(get('quantity')), quantity_unit: get('quantity_unit'), city: get('city'), pickup_address: get('pickup_address'), ...coordinates, expiry_time: date.toISOString(), image_url: get('image_url') || null, food_type: get('food_type'), prepared_at: prepared ? new Date(prepared).toISOString() : null, allergens: get('ingredients'), storage_instructions: get('storage'), pickup_start: window.start, pickup_end: window.end, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', handling_acknowledged: fields.has('handling_acknowledged') });
      form.reset(); setMessage('Your food listing has been published.'); onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish the listing.');
    } finally { setBusy(false); }
  }
  return <section className="mt-8" aria-labelledby="donation-heading">
    <h2 id="donation-heading" className="text-xl font-bold">Share food</h2>
    {!publishing && <p role="status">Publishing is paused until the server can save food safety and pickup details.</p>}
    <form onSubmit={submit} className="mt-3 space-y-3">
      <label className="block text-sm font-semibold">Title<input className={input} name="title" maxLength={160} required /></label>
      <label className="block text-sm font-semibold">Category<select className={input} name="category_id" defaultValue="" required><option value="" disabled>{categoriesLoading ? 'Loading categories…' : 'Choose a category'}</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      {categoryError && <div><p role="alert" className="text-sm text-paprika">{categoryError}</p><button type="button" onClick={() => setCategoryAttempt(value => value + 1)} className="text-sm font-semibold text-basil underline">Retry loading categories</button></div>}
      <label className="block text-sm font-semibold">Description<textarea className={input} name="description" maxLength={5000} required /></label>
      <label className="block text-sm font-semibold">Food type<select className={input} name="food_type" defaultValue="" required><option value="" disabled>Choose a type</option><option value="Prepared">Prepared food</option><option value="Packaged">Packaged food</option><option value="Fresh produce">Fresh produce</option><option value="Other">Other</option></select></label>
      <label className="block text-sm font-semibold">Prepared at <span className="font-normal text-coffee-light">(if known)</span><input className={input} name="prepared_at" type="datetime-local" /></label>
      <label className="block text-sm font-semibold">Ingredients and allergens<textarea className={input} name="ingredients" maxLength={1000} required placeholder="List known ingredients and allergens, or say unknown" /></label>
      <fieldset className="space-y-3 rounded-xl border border-ivory-border p-3"><legend className="px-1 text-sm font-semibold">Dietary declarations (optional)</legend><p className="text-xs text-coffee-light">Declare only what you know. No nuts declared does not guarantee absence of cross-contact.</p>{([['vegetarian','Vegetarian'],['nut_free','No nuts in known ingredients']] as const).map(([name,label]) => <label key={name} className="block text-sm">{label}<select name={name} defaultValue="" className={input}><option value="">Unknown / not declared</option><option value="true">Yes</option><option value="false">No</option></select></label>)}</fieldset>
      <label className="block text-sm font-semibold">Storage instructions<input className={input} name="storage" maxLength={500} required placeholder="Describe storage, or say unknown" /></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold">Pickup starts<input className={input} name="pickup_start" type="datetime-local" required /></label><label className="block text-sm font-semibold">Pickup ends<input className={input} name="pickup_end" type="datetime-local" required /></label></div>
      <div className="grid grid-cols-2 gap-3"><label className="block text-sm font-semibold">Quantity<input className={input} name="quantity" type="number" min="1" step="1" required /></label><label className="block text-sm font-semibold">Unit<input className={input} name="quantity_unit" maxLength={50} required /></label></div>
      <label className="block text-sm font-semibold">City<input className={input} name="city" maxLength={100} required /></label>
      <label className="block text-sm font-semibold">Pickup address<input className={input} name="pickup_address" maxLength={250} required /></label>
      <p className="text-xs text-coffee-light">Your map coordinates are currently visible to signed-in users before a request is approved. Use a public meeting point if you do not want to reveal a private location. Avoid putting your address or phone number in the public description.</p>
      <div className="grid grid-cols-2 gap-3"><label className="block text-sm font-semibold">Latitude<input ref={latitude} className={input} name="latitude" type="number" min="-90" max="90" step="any" required /></label><label className="block text-sm font-semibold">Longitude<input ref={longitude} className={input} name="longitude" type="number" min="-180" max="180" step="any" required /></label></div>
      <button type="button" onClick={useMyLocation} disabled={locating} className="text-sm font-semibold text-basil underline disabled:opacity-50">{locating ? 'Finding location…' : 'Use my current location'}</button>
      <label className="block text-sm font-semibold">Do not use after <span className="font-normal text-coffee-light">(donor-provided)</span><input className={input} name="expiry_time" type="datetime-local" required /><span className="mt-1 block text-xs font-normal text-coffee-light">The listing closes at this time. The app does not verify whether the food is safe.</span></label>
      <label className="block text-sm font-semibold">Food image URL (optional)<input className={input} name="image_url" type="url" placeholder="https://…" /></label>
      <label className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" name="handling_acknowledged" required /><span>I have described the food and its storage honestly. I understand that FoodSaver does not inspect or certify food.</span></label>
      {error && <p role="alert" className="text-sm text-paprika">{error}</p>}{message && <p role="status" className="text-sm text-basil">{message}</p>}
      <button className="rounded-xl bg-marigold px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={!publishing || busy || categoriesLoading || categories.length === 0}>{busy ? 'Publishing…' : 'Publish food'}</button>
    </form>
  </section>;
}

