import { RecoveryBoundary } from './RecoveryBoundary.tsx';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getAvailableListings, getListingImageUrl, isListingDisplayable, type PublicListing } from '../services/listings.ts';
import { claimDonation, requestCourier } from '../services/marketplace.ts';
import { calculateDistanceKm } from '../domain/rules.ts';
import { getSupabaseClient } from '../services/supabase.ts';
import { clearLocation, loadLocation, parseCoordinates, saveLocation, type Coordinates } from '../services/location.ts';
import { formatListingShare } from '../domain/shareListing.ts';
import { useLiveUpdates } from '../services/liveUpdates.ts';
import { defaultPreferences, getDiscoveryPreferences, matchesDietaryPreferences, saveDiscoveryPreferences } from '../services/discoveryPreferences.ts';
import { expiryLabel } from '../domain/expiry.ts';
import { actionToast } from '../services/actionToasts.ts';

const ListingMap = lazy(() => import('./ListingMap.tsx').then(module => ({ default: module.ListingMap })));

export function AvailableListings({ role, revision, onRequested, openMap = 0 }: { role: string; revision: number; onRequested: () => void; openMap?: number }) {
  const [listings, setListings] = useState<PublicListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [claiming, setClaiming] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [pickupModes, setPickupModes] = useState<Record<string, 'SELF' | 'RUNNER'>>({});
  const [dropoffAddresses, setDropoffAddresses] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [showMap, setShowMap] = useState(false);
  const [position, setPosition] = useState<Coordinates | null>(() => { try { return loadLocation(window.localStorage); } catch { return null; } });
  const [radius, setRadius] = useState(0);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [manualLocation, setManualLocation] = useState(false);
  const [selectingLocation, setSelectingLocation] = useState(false);
  const [manualLatitude, setManualLatitude] = useState('');
  const [manualLongitude, setManualLongitude] = useState('');
  const locationRequest = useRef(0);
  const [sort, setSort] = useState<'expiry' | 'nearest'>(position ? 'nearest' : 'expiry');
  const [reportId, setReportId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportCategory, setReportCategory] = useState('');
  const [reporting, setReporting] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [savedOnly, setSavedOnly] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const { revision: liveRevision, connection } = useLiveUpdates(['listings', 'preferences']);
  const { revision: preferenceRevision } = useLiveUpdates(['preferences']);
  const [preferences, setPreferences] = useState(defaultPreferences);
  const [preferenceError, setPreferenceError] = useState('');
  const [savingAlerts, setSavingAlerts] = useState(false);
  useEffect(() => {
    if (role !== 'RECEIVER') return;
    let active = true;
    getDiscoveryPreferences().then(value => { if (active) { setPreferences(value); setRadius(value.radius_km); setPreferenceError(''); } }).catch(() => { if (active) setPreferenceError('Could not load discovery preferences.'); });
    return () => { active = false; };
  }, [role, preferenceRevision]);
  async function toggleAlerts() {
    if (!position && !preferences.alerts) { setPreferenceError('Choose your location before enabling nearby alerts.'); return; }
    setSavingAlerts(true); setPreferenceError('');
    try { const next = { ...preferences, alerts: !preferences.alerts, latitude: position?.latitude ?? preferences.latitude, longitude: position?.longitude ?? preferences.longitude, radius_km: radius || 15 }; await saveDiscoveryPreferences(next); setPreferences(next); }
    catch { setPreferenceError('Could not save nearby alerts. Please try again.'); }
    finally { setSavingAlerts(false); }
  }

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => () => { locationRequest.current++; }, []);

  useEffect(() => {
    let active = true;
    getSupabaseClient().rpc('mealshare_saved_listing_ids').then(({ data, error }) => {
      if (!active) return;
      if (error || !Array.isArray(data)) setError('Could not load saved food.');
      else setSavedIds(data);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => { if (openMap) setShowMap(true); }, [openMap]);

  const refresh = useCallback(async (signal: { active: boolean }, notify = false) => {
    setLoading(true);
    setError('');
    try {
      const result = await getAvailableListings();
      if (signal.active) { setListings(result); setClock(Date.now()); if (notify) actionToast.success('Listings refreshed.'); }
    } catch (cause) {
      if (signal.active) { setListings([]); setError(cause instanceof Error && cause.message.startsWith('Discovery is paused') ? cause.message : 'Could not load available food. Please try again.'); if (notify) actionToast.error('Could not refresh available food. Please try again.'); }
    } finally {
      if (signal.active) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const signal = { active: true };
    void refresh(signal);
    return () => { signal.active = false; };
  }, [refresh, revision, liveRevision]);

  const currentListings = useMemo(() => listings.filter(item => isListingDisplayable(item.expiry_time, clock, item.pickup_end)), [listings, clock]);
  const categories = useMemo(() => [...new Set(currentListings.map(item => item.category).filter((item): item is string => Boolean(item)))].sort(), [currentListings]);
  const filtered = useMemo(() => currentListings.filter(item => {
    const matchesSearch = [item.title, item.description, item.city, item.donor_name].some(value => value?.toLowerCase().includes(search.trim().toLowerCase()));
    const matchesCategory = !category || item.category === category;
    const distance = position && item.latitude !== null && item.longitude !== null ? calculateDistanceKm(position, { latitude: item.latitude, longitude: item.longitude }) : null;
    return matchesSearch && matchesCategory && matchesDietaryPreferences(item, preferences) && (!savedOnly || savedIds.includes(item.id)) && (!position || radius === 0 || (distance !== null && distance <= radius));
  }).sort((a, b) => {
    if (sort === 'expiry' || !position) return new Date(a.expiry_time).getTime() - new Date(b.expiry_time).getTime();
    if (a.latitude === null || a.longitude === null) return 1;
    if (b.latitude === null || b.longitude === null) return -1;
    return calculateDistanceKm(position, { latitude: a.latitude, longitude: a.longitude }) - calculateDistanceKm(position, { latitude: b.latitude, longitude: b.longitude });
  }), [currentListings, search, category, position, radius, sort, savedOnly, savedIds, preferences]);

  function useMyLocation() {
    if (!window.isSecureContext) { setLocationError('Location requires HTTPS or localhost. Use manual coordinates or open the secure site.'); return; }
    if (!navigator.geolocation) { setLocationError('Location is not available in this browser. You can still browse all listings.'); return; }
    setLocating(true); setLocationError('');
    const request = ++locationRequest.current;
    const timer = window.setTimeout(() => { if (locationRequest.current === request) { locationRequest.current++; setLocating(false); setLocationError('Finding your location timed out. Try again, choose your area on the map, or enter coordinates.'); } }, 20000);
    const finish = () => { window.clearTimeout(timer); if (locationRequest.current !== request) return false; locationRequest.current++; setLocating(false); return true; };
    try { navigator.geolocation.getCurrentPosition(value => {
      if (!finish()) return;
      const coordinates = parseCoordinates(String(value.coords.latitude), String(value.coords.longitude));
      if (!coordinates) { setLocationError('Your device returned an invalid location. Try again or enter coordinates manually.'); return; }
      updateLocation(coordinates);
    }, error => { if (!finish()) return; setLocationError(error.code === 1 ? 'Location permission was denied. Enable location access in your browser settings, or choose your area on the map.' : error.code === 3 ? 'Finding your location timed out. Try again or choose your area on the map.' : 'Your location is unavailable. Check your device settings or choose your area on the map.'); }, { timeout: 15000, maximumAge: 60000 }); }
    catch { if (finish()) setLocationError('Your browser could not start location. Try again or enter coordinates manually.'); }
  }
  const updateLocation = useCallback((value: Coordinates) => {
    setPosition(value); setSort('nearest'); setLocationError('');
    try { saveLocation(window.localStorage, value); } catch { /* Browsing remains available without storage. */ }
  }, []);
  const selectMapLocation = useCallback((value: Coordinates) => {
    locationRequest.current++;
    setLocating(false);
    updateLocation(value);
    setSelectingLocation(false);
  }, [updateLocation]);
  function forgetLocation() {
    setPosition(null); setRadius(0); setSort('expiry');
    try { clearLocation(window.localStorage); } catch { /* Browsing remains available without storage. */ }
  }

  async function claim(listing: PublicListing) {
    const { id, supports_dropoff } = listing;
    setClaiming(id); setError(''); setNotice('');
    try {
      const mode = pickupModes[id] ?? 'SELF';
      if (mode === 'RUNNER') {
        if (supports_dropoff !== true) throw new Error('Courier requests are paused. Choose self pickup.');
        await requestCourier(id, dropoffAddresses[id] ?? '');
        setDropoffAddresses(current => {
          const next = { ...current };
          delete next[id];
          return next;
        });
      } else {
        await claimDonation(id, mode);
      }
      setNotice('Your request has been sent to the donor.');
      onRequested();
    }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not request this food.'); }
    finally { setClaiming(null); }
  }
  async function report(id: string) {
    setReporting(true); setError(''); setNotice('');
    const reason = [reportCategory, reportReason.trim()].filter(Boolean).join(': ');
    try {
      const { error: requestError } = await getSupabaseClient().rpc('mealshare_report_listing', { donation_id: id, reason });
      if (requestError) throw requestError;
      setNotice('Your report has been submitted. A person must review it; the listing is not automatically hidden.'); setReportId(null); setReportReason(''); setReportCategory('');
    } catch { setError('Could not submit the report. Check the reason and try again.'); }
    finally { setReporting(false); }
  }
  async function toggleSaved(id: string) {
    const saved = !savedIds.includes(id);
    setSavingId(id); setError('');
    const { error: requestError } = await getSupabaseClient().rpc('mealshare_set_saved_listing', { donation_id: id, saved });
    if (requestError) setError('Could not update saved food. Please try again.');
    else setSavedIds(current => saved ? [...current, id] : current.filter(item => item !== id));
    setSavingId(null);
  }
  async function shareListing(listing: PublicListing) {
    setError(''); setNotice('');
    const text = formatListingShare(listing, `${window.location.origin}/`);
    try {
      if (navigator.share) await navigator.share({ title: 'Food available on FoodSaver', text });
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); setNotice('Listing summary copied. You can paste it into a message.'); actionToast.success('Listing summary copied to your clipboard.'); }
      else setError('Sharing is not available in this browser.');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError('Could not share this listing. Please try again.');
    }
  }

  return <section className="mt-8" aria-labelledby="available-heading">
    <div className="flex items-center justify-between gap-3">
      <h2 id="available-heading" className="text-xl font-bold text-coffee-dark">{openMap ? 'Surplus Food Map' : 'Available Surplus Nearby'}</h2>
      <button type="button" disabled={loading} onClick={() => { void refresh({ active: true }, true); }} className="text-sm font-semibold text-basil underline underline-offset-4 disabled:opacity-50">Refresh</button>
    </div>
    <p className="mt-2 text-xs text-coffee-light" role="status">{connection === 'live' ? 'Live updates connected' : 'Connecting live updates; checking automatically every 30 seconds.'}</p>
    {(preferences.vegetarian || preferences.nut_free) && <p className="mt-2 text-sm">Saved filters: {[preferences.vegetarian && 'donor-declared vegetarian', preferences.nut_free && 'donor-declared no nuts'].filter(Boolean).join(', ')}. Unknown declarations are excluded. Change these in Account.</p>}
    {preferenceError && <p role="alert" className="mt-2 text-sm text-paprika">{preferenceError}</p>}
    {notice && <p role="status" className="mt-3 text-sm text-basil">{notice}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-paprika">{error}</p>}
    <p className="mt-4 rounded-xl border border-ivory-border bg-white p-3 text-sm text-coffee-light">Food details and allergen information are provided by donors and are not verified. Ratings and handover codes do not certify food safety. If you are unsure about food, do not consume it.</p>
    <div className="mt-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-ivory-border bg-white p-4">
        <div><p className="text-sm font-bold">{position ? 'Using your selected location' : 'Browse all available food'}</p><p className="mt-1 text-xs text-coffee-light">{position ? 'Saved on this device until you clear it; distances are estimates.' : 'Use your location to find food nearby.'}</p></div>
        <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={useMyLocation} disabled={locating} className="min-h-11 rounded-xl bg-basil px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{locating ? 'Finding location…' : position ? 'Refresh location' : 'Use my current location'}</button><button type="button" onClick={() => setSelectingLocation(value => !value)} className="min-h-11 text-sm font-semibold text-basil underline">{selectingLocation ? 'Close location map' : 'Choose on map'}</button><button type="button" onClick={() => setManualLocation(value => !value)} className="min-h-11 text-sm font-semibold text-basil underline">{manualLocation ? 'Hide manual entry' : 'Enter coordinates'}</button>{position && <><label className="text-sm">Within <select value={radius} onChange={event => setRadius(Number(event.target.value))} className="min-h-11 rounded-lg border border-ivory-border p-1"><option value={0}>Any distance</option><option value={3}>3 km</option><option value={5}>5 km</option><option value={10}>10 km</option><option value={15}>15 km</option><option value={25}>25 km</option></select></label><button type="button" disabled={locating} onClick={forgetLocation} className="min-h-11 text-sm text-basil underline disabled:opacity-50">Clear location</button></>}</div>
      </div>
      {selectingLocation && <div><p className="text-sm text-coffee-light">Zoom in to your area, then select a point on the map. You can change or clear it at any time.</p><RecoveryBoundary message="The map could not load. You can use the listing and location controls below."><Suspense fallback={<p role="status" className="mt-2 text-sm">Loading location map…</p>}><ListingMap listings={currentListings} position={position} label="Choose your location on the map" onSelect={selectMapLocation} /></Suspense></RecoveryBoundary></div>}
      {manualLocation && <form onSubmit={event => { event.preventDefault(); const value = parseCoordinates(manualLatitude, manualLongitude); if (!value) { setLocationError('Enter a valid latitude (-90 to 90) and longitude (-180 to 180).'); return; } updateLocation(value); setManualLocation(false); }} className="grid gap-3 rounded-xl border border-ivory-border bg-white p-4 sm:grid-cols-2"><label className="text-sm font-semibold">Latitude<input type="number" step="any" min="-90" max="90" required value={manualLatitude} onChange={event => setManualLatitude(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-ivory-border px-3" /></label><label className="text-sm font-semibold">Longitude<input type="number" step="any" min="-180" max="180" required value={manualLongitude} onChange={event => setManualLongitude(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border border-ivory-border px-3" /></label><button type="submit" disabled={locating} className="min-h-11 rounded-lg bg-basil px-4 text-sm font-semibold text-white disabled:opacity-50">Use coordinates</button></form>}
      {locationError && <p role="alert" className="text-sm text-paprika">{locationError}</p>}
      <div className="flex flex-wrap items-center gap-3"><label className="block w-full max-w-md"><span className="sr-only">Search food</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search food, donor or city" className="w-full rounded-xl border border-ivory-border bg-white px-4 py-2.5 text-sm" /></label>{!openMap && <button type="button" onClick={() => setShowMap(value => !value)} className="text-sm font-semibold text-basil underline">{showMap ? 'Hide map' : 'Show map'}</button>}</div>
      <div className="flex flex-wrap items-center gap-4"><label className="text-sm font-semibold">Sort by <select value={sort} onChange={event => setSort(event.target.value as 'expiry' | 'nearest')} className="rounded-lg border border-ivory-border bg-white p-2"><option value="expiry">Expiring soon</option><option value="nearest" disabled={!position}>Nearest (requires location)</option></select></label><span className="text-sm text-coffee-light">{filtered.length} {filtered.length === 1 ? 'listing' : 'listings'}</span>{(search || category || radius || sort !== 'expiry' || savedOnly) && <button type="button" disabled={locating} onClick={() => { setSearch(''); setCategory(''); setRadius(0); setSort('expiry'); setSavedOnly(false); }} className="min-h-11 text-sm font-semibold text-basil underline disabled:opacity-50">Clear filters</button>}</div>
      <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly(value => !value)} className={`rounded-xl border border-ivory-border px-4 py-2 text-sm font-semibold ${savedOnly ? 'bg-basil text-white' : 'bg-white text-coffee-dark'}`}>{savedOnly ? 'Showing saved food' : 'Show saved food'}</button>
      <div className="flex gap-2 overflow-x-auto pb-2" aria-label="Food categories"><button type="button" aria-pressed={!category} onClick={() => setCategory('')} className={`whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold ${!category ? 'bg-coffee-dark text-white' : 'border border-ivory-border bg-white'}`}>All Food ({currentListings.length})</button>{categories.map(name => <button type="button" key={name} aria-pressed={category === name} onClick={() => setCategory(name)} className={`whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold ${category === name ? 'bg-coffee-dark text-white' : 'border border-ivory-border bg-white'}`}>{name} ({currentListings.filter(item => item.category === name).length})</button>)}</div>
    </div>
    {(openMap || showMap) && <RecoveryBoundary message="The map could not load. You can use the listing and location controls below."><Suspense fallback={<p role="status" className="mt-3 text-sm text-coffee-light">Loading map…</p>}><ListingMap listings={filtered} position={position} now={clock} /></Suspense></RecoveryBoundary>}
    {loading ? <p role="status" className="mt-3 text-sm text-coffee-light">Loading listings…</p>
      : filtered.length === 0 && !error ? <div className="mt-3 rounded-xl border border-ivory-border bg-white p-4"><p className="text-sm text-coffee-light">{savedOnly ? 'No available saved food matches your filters.' : currentListings.length === 0 ? 'No food is available right now. New listings will appear automatically.' : 'No food matches your filters right now.'}</p>{position && radius > 0 && radius < 15 && <button type="button" onClick={() => setRadius(15)} className="mt-3 mr-4 font-semibold text-basil underline">Expand to 15 km</button>}{role === 'RECEIVER' && <><button type="button" disabled={savingAlerts} aria-pressed={preferences.alerts} onClick={() => { void toggleAlerts(); }} className="mt-3 text-sm font-semibold text-basil underline disabled:opacity-50">{preferences.alerts ? 'Turn off nearby food alerts' : 'Notify me when food is posted nearby'}</button><p className="mt-2 text-xs text-coffee-light">Alerts appear in your FoodSaver notification inbox. Enabling alerts saves your selected location for matching; no background location tracking is used.</p></>}</div>
      : <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(listing => <li key={listing.id} className="overflow-hidden rounded-2xl border border-ivory-border bg-white p-4">
        {getListingImageUrl(listing.image_url) ? <img src={getListingImageUrl(listing.image_url)!} alt={listing.title} loading="lazy" onError={event => { event.currentTarget.hidden = true; }} className="mb-3 h-40 w-full rounded-lg object-cover" /> : <div className="mb-3 h-40 rounded-lg bg-ivory" aria-hidden="true" />}
        <h3 className="font-bold text-coffee-dark">{listing.title}</h3>
        <p className="mt-2 inline-block rounded bg-ivory px-2 py-1 text-xs font-semibold text-basil">{expiryLabel(listing.expiry_time, clock, listing.pickup_end)}</p>
        {listing.donor_name && <p className="mt-1 text-sm text-coffee-light">From {listing.donor_name}{listing.donor_rating !== null && listing.donor_rating !== undefined && ` · ${listing.donor_rating} / 5 (${listing.rating_count ?? 0} ${listing.rating_count === 1 ? 'review' : 'reviews'})`}</p>}
        <button type="button" disabled={savingId !== null} aria-pressed={savedIds.includes(listing.id)} onClick={() => { void toggleSaved(listing.id); }} className="mt-2 text-sm font-semibold text-basil underline disabled:opacity-50">{savedIds.includes(listing.id) ? 'Remove from saved' : 'Save food'}</button>
        <button type="button" onClick={() => { void shareListing(listing); }} className="ml-4 mt-2 text-sm font-semibold text-basil underline" aria-label={`Share ${listing.title}`}>Share</button>
        {listing.description && <p className="mt-1 whitespace-pre-line text-sm text-coffee-light">{listing.description}</p>}
        <p className="mt-2 text-sm text-coffee-light">{[listing.category, listing.city, listing.quantity === null ? null : `${listing.quantity} ${listing.quantity_unit ?? ''}`.trim()].filter(Boolean).join(' · ')}</p>
        {listing.pickup_start && listing.pickup_end && Number.isFinite(Date.parse(listing.pickup_start)) && <p className="mt-1 text-sm text-coffee-light">Pickup: {new Date(listing.pickup_start).toLocaleString()} – {new Date(listing.pickup_end).toLocaleString()}</p>}
        <p className="mt-1 text-sm text-coffee-light">Donor says do not use after {new Date(listing.expiry_time).toLocaleString()}</p>
        {position && listing.latitude !== null && listing.longitude !== null && <p className="mt-1 text-sm text-coffee-light">{listing.location_precision === 'coarse' ? 'About ' : ''}{calculateDistanceKm(position, { latitude: listing.latitude, longitude: listing.longitude }).toFixed(1)} km away</p>}
        {role === 'RECEIVER' && <div className="mt-3 space-y-2">
          <label className="block text-sm font-semibold">Pickup for {listing.title}
            <select value={pickupModes[listing.id] ?? 'SELF'} onChange={event => setPickupModes(current => ({ ...current, [listing.id]: event.target.value as 'SELF' | 'RUNNER' }))} className="ml-2 rounded-lg border border-ivory-border p-2">
              <option value="SELF">I will collect</option>{listing.supports_dropoff === true && <option value="RUNNER">Request a courier</option>}
            </select>
          </label>
          {pickupModes[listing.id] === 'RUNNER' && <>
            <p className="text-xs text-coffee-light">A courier is not guaranteed. You can coordinate pickup with the donor if none is available.</p>
            {listing.supports_dropoff && <label className="block text-sm font-semibold">Drop-off address
              <input value={dropoffAddresses[listing.id] ?? ''} onChange={event => setDropoffAddresses(current => ({ ...current, [listing.id]: event.target.value }))} maxLength={250} className="mt-1 block w-full rounded-lg border border-ivory-border p-2" />
              <span className="block font-normal text-coffee-light">Shared with the assigned courier after collection.</span>
            </label>}
          </>}
          <button type="button" onClick={() => { void claim(listing); }} disabled={claiming !== null} className="rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{claiming === listing.id ? 'Requesting…' : 'Request food'}</button>
        </div>}
        {role !== 'DONOR' && (reportId === listing.id ? <form className="mt-3 space-y-2" onSubmit={event => { event.preventDefault(); void report(listing.id); }}><label className="block text-sm">What happened?<select value={reportCategory} onChange={event => setReportCategory(event.target.value)} required className="mt-1 block w-full rounded-lg border border-ivory-border bg-white p-2"><option value="" disabled>Choose a reason</option><option value="Food safety concern">Food safety concern</option><option value="Food was not as described">Food was not as described</option><option value="Food was not available">Food was not available</option><option value="Other listing concern">Other listing concern</option></select></label><label className="block text-sm">More information (optional)<textarea value={reportReason} onChange={event => setReportReason(event.target.value)} maxLength={200} className="mt-1 block w-full rounded-lg border border-ivory-border p-2" /></label><p className="text-xs text-coffee-light">Please avoid sharing medical details. A report does not automatically hide a listing or provide emergency assistance.</p><button disabled={reporting} className="rounded-lg bg-paprika px-3 py-2 text-sm font-semibold text-white">Submit report</button><button type="button" onClick={() => { setReportId(null); setReportReason(''); setReportCategory(''); }} className="ml-3 text-sm underline">Cancel</button></form> : <button type="button" onClick={() => { setReportId(listing.id); setReportReason(''); setReportCategory(''); }} className="mt-3 block text-sm text-coffee-light underline">Report listing</button>)}
      </li>)}</ul>}
  </section>;
}


