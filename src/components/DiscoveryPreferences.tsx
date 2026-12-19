import { useEffect, useRef, useState, type FormEvent } from 'react';
import { defaultPreferences, getDiscoveryPreferences, saveDiscoveryPreferences } from '../services/discoveryPreferences.ts';
import { loadLocation } from '../services/location.ts';
import { useLiveUpdates } from '../services/liveUpdates.ts';

export function DiscoveryPreferences() {
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { revision } = useLiveUpdates(['preferences']);
  const draftVersion = useRef(0);
  const savedVersion = useRef(0);
  const readGeneration = useRef(0);
  function edit(next: typeof preferences) {
    draftVersion.current++;
    setNotice('');
    setPreferences(next);
  }
  useEffect(() => {
    const generation = ++readGeneration.current;
    let active = true;
    getDiscoveryPreferences().then(value => { if (active && generation === readGeneration.current && draftVersion.current === savedVersion.current) { setPreferences(value); setLoaded(true); setError(''); } }).catch(() => { if (active) setError('Could not load discovery preferences.'); });
    return () => { active = false; };
  }, [revision]);
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      let location = null;
      try { location = loadLocation(window.localStorage); } catch {}
      const next = { ...preferences, latitude: location?.latitude ?? preferences.latitude, longitude: location?.longitude ?? preferences.longitude };
      if (next.alerts && (next.latitude === null || next.longitude === null)) throw new Error('Choose a location in Discover Food before enabling nearby alerts.');
      const version = draftVersion.current;
      await saveDiscoveryPreferences(next);
      readGeneration.current++;
      savedVersion.current = version;
      if (draftVersion.current === version) { setPreferences(next); setNotice('Discovery preferences saved.'); }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save discovery preferences.'); }
    finally { setBusy(false); }
  }
  return <section className="mt-6 rounded-2xl border border-ivory-border bg-white p-5" aria-labelledby="discovery-preferences-heading">
    <h2 id="discovery-preferences-heading" className="font-bold">Food preferences and nearby alerts</h2>
    <p className="mt-2 text-sm text-coffee-light">Only explicit donor declarations match dietary filters. Unknown information is excluded. These filters do not establish that food is safe for an allergy; confirm ingredients and cross-contact with the donor.</p>
    {error && <p role="alert" className="mt-3 text-sm text-paprika">{error}</p>}{notice && <p role="status" className="mt-3 text-sm text-basil">{notice}</p>}
    {loaded && <form onSubmit={save} className="mt-4 space-y-4">
      <label className="flex items-center gap-3"><input type="checkbox" checked={preferences.vegetarian} onChange={e => edit({ ...preferences, vegetarian: e.target.checked })} />Vegetarian (donor-declared)</label>
      <label className="flex items-center gap-3"><input type="checkbox" checked={preferences.nut_free} onChange={e => edit({ ...preferences, nut_free: e.target.checked })} />No nuts declared by donor</label>
      <label className="block text-sm font-semibold">Discovery and alert radius<select className="ml-3 rounded-lg border border-ivory-border p-2" value={preferences.radius_km} onChange={e => edit({ ...preferences, radius_km: Number(e.target.value) })}>{[3,5,10,15,25].map(radius => <option key={radius} value={radius}>{radius} km</option>)}</select></label>
      <label className="flex items-center gap-3"><input type="checkbox" checked={preferences.alerts} onChange={e => edit({ ...preferences, alerts: e.target.checked })} />Notify me when matching food is posted nearby</label>
      <p className="text-xs text-coffee-light">Alerts appear in FoodSaver. Saving uses your selected Discover Food location for server-side matching. Turning alerts off stops new alerts; it does not delete old notifications.</p>
      <button disabled={busy} className="rounded-lg bg-basil px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save discovery preferences'}</button>
    </form>}
  </section>;
}
