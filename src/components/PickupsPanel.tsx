import { usePilotCapabilities } from '../services/pilotCapabilities.ts';
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { clearPickupLocation, confirmDelivery, getMyClaims, getMyPickups, getRunnerJobs, recoverPickup, renewPickupCode, startPickup, updatePickupLocation, verifyPickup, type ClaimSummary, type PickupRecoveryAction, type PickupSummary, type RunnerJob } from '../services/marketplace.ts';
import { ClaimChat } from './ClaimChat.tsx';
import { RequestIncident } from './RequestIncident.tsx';
import { useLiveUpdates } from '../services/liveUpdates.ts';
import { getSupabaseClient } from '../services/supabase.ts';
import { HandoverQr } from './HandoverQr.tsx';
import { actionToast } from '../services/actionToasts.ts';

const ListingMap = lazy(() => import('./ListingMap.tsx').then(module => ({ default: module.ListingMap })));

function hasFreshLocation(pickup: PickupSummary, now: number) {
  return (pickup.pickup_status === 'EN_ROUTE' || pickup.pickup_status === 'COLLECTED')
    && pickup.last_location_update !== null && now - Date.parse(pickup.last_location_update) < 120000;
}

export function PickupsPanel({ role, revision, onChange }: { role: string; revision: number; onChange: () => void }) {
  const capabilities = usePilotCapabilities();
  const [pickups, setPickups] = useState<PickupSummary[]>([]);
  const [jobs, setJobs] = useState<RunnerJob[]>([]);
  const [readyClaims, setReadyClaims] = useState<ClaimSummary[]>([]);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [chatId, setChatId] = useState<string | null>(null);
  const [showMap, setShowMap] = useState<boolean | null>(null);
  const { revision: liveRevision } = useLiveUpdates(['activity']);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [clearRetry, setClearRetry] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<{ id: string; action: 'RELEASE' | 'UNASSIGN' } | null>(null);
  const [locationRevision, setLocationRevision] = useState(0);
  const watch = useRef<{ id: string; number: number } | null>(null);
  const locationPending = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getMyPickups(), role === 'RUNNER' ? getRunnerJobs() : Promise.resolve([]), role === 'RECEIVER' ? getMyClaims() : Promise.resolve([])])
      .then(([loadedPickups, loadedJobs, claims]) => { if (active) { setPickups(loadedPickups); setJobs(loadedJobs); setReadyClaims(claims.filter(claim => claim.status === 'APPROVED' && claim.pickup_mode === 'SELF' && !claim.pickup_started)); setLoadError(''); } })
      .catch(() => { if (active) setLoadError('Could not load pickup information.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [role, revision, locationRevision, liveRevision]);

  useEffect(() => {
    const timer = window.setInterval(() => setLocationRevision(value => value + 1), 20000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => () => {
    const current = watch.current;
    if (!current) return;
    navigator.geolocation.clearWatch(current.number);
    watch.current = null;
    void Promise.resolve(locationPending.current).then(() => clearPickupLocation(current.id)).catch(() => {});
  }, []);
  useEffect(() => {
    if (sharingId && !pickups.some(pickup => pickup.id === sharingId && pickup.can_share_location && pickup.can_clear_location)) {
      if (watch.current) navigator.geolocation.clearWatch(watch.current.number);
      watch.current = null;
      setSharingId(null);
    }
  }, [pickups, sharingId]);

  async function removeLocation(id: string) {
    setClearing(true);
    setClearRetry(null);
    try {
      // Finish any in-flight update before clearing its result.
      await locationPending.current;
      await clearPickupLocation(id);
      actionToast.success('Location sharing stopped.');
      setLocationRevision(value => value + 1);
    } catch {
      setClearRetry(id);
    } finally {
      setClearing(false);
    }
  }

  function stopSharing() {
    const current = watch.current;
    if (!current) return;
    navigator.geolocation.clearWatch(current.number);
    watch.current = null;
    setSharingId(null);
    void removeLocation(current.id);
  }
  function startSharing(id: string) {
    if (watch.current || clearing || clearRetry) return;
    if (!navigator.geolocation) { setError('Location sharing is not supported by this browser.'); return; }
    setError('');
    let lastSent = 0;
    let announced = false;
    const number = navigator.geolocation.watchPosition(position => {
      if (watch.current?.number !== number || Date.now() - lastSent < 15000 || locationPending.current) return;
      lastSent = Date.now();
      locationPending.current = updatePickupLocation(id, position.coords.latitude, position.coords.longitude)
        .then(() => { if (watch.current?.number === number) { setLocationRevision(value => value + 1); if (!announced) { announced = true; actionToast.success('Live location sharing started.'); } } })
        .catch(() => { if (watch.current?.number === number) setError('Could not update your location. Check that this pickup is still active.'); })
        .finally(() => { locationPending.current = null; });
    }, () => {
      if (watch.current?.number !== number) return;
      setError('Location permission was denied or your location is unavailable.');
      stopSharing();
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    watch.current = { id, number };
    setSharingId(id);
  }

  async function accept(id: string) {
    setBusy(true); setError(''); setNotice('');
    try { await startPickup(id); setNotice('Pickup accepted. Your handover code is shown below.'); onChange(); }
    catch { setError('Could not accept this pickup. It may already have been assigned.'); }
    finally { setBusy(false); }
  }

  async function verify(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const code = String(new FormData(form).get('code') ?? '');
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await verifyPickup(id, code);
      if (result.status === 'VERIFIED') { setNotice('Pickup verified.'); form.reset(); onChange(); }
      else if (result.status === 'INVALID') setError(`Incorrect code. ${result.remaining_attempts ?? 0} attempts remaining.`);
      else if (result.status === 'LOCKED') { setError('This handover code is locked.'); onChange(); }
      else if (result.status === 'EXPIRED') setError('This handover code has expired.');
      else if (result.status === 'WINDOW_CLOSED') setError('This pickup is outside its scheduled window. The handover cannot be verified.');
      else setError('This pickup is no longer available for verification.');
    } catch { setError('Could not verify the pickup.'); }
    finally { setBusy(false); }
  }
  async function renew(id: string) {
    setBusy(true); setError(''); setNotice('');
    try { await renewPickupCode(id); setNotice('A new handover code has been issued.'); onChange(); }
    catch { setError('Could not renew the code. Locked or completed pickups cannot be renewed.'); }
    finally { setBusy(false); }
  }
  async function confirmReceipt(id: string) {
    setBusy(true); setError(''); setNotice('');
    try { await confirmDelivery(id); setNotice('Delivery confirmed.'); onChange(); }
    catch { setError('Could not confirm delivery. Please try again.'); }
    finally { setBusy(false); }
  }

  async function recover(claimId: string, action: Exclude<PickupRecoveryAction, 'COLLECT_SELF'>) {
    setBusy(true); setError(''); setNotice('');
    try {
      await recoverPickup(claimId, action);
      setRecovery(null);
      setNotice(action === 'RESET_CODE' ? 'A new code is available to the person collecting the food.'
        : action === 'UNASSIGN' ? 'You left this pickup.' : 'Reservation released.');
      onChange();
    } catch {
      setError('Could not update this pickup. Its status may have changed.');
    } finally {
      setBusy(false);
    }
  }

  const currentTime = Date.now();
  const activePickups = pickups.filter(pickup => ['EN_ROUTE', 'COLLECTED'].includes(pickup.pickup_status));
  const mapVisible = showMap ?? activePickups.length > 0;
  const mapPoints = activePickups.flatMap(pickup => [
    { id: `pickup-${pickup.id}`, title: `Pickup: ${pickup.title}`, latitude: pickup.pickup_latitude ?? null, longitude: pickup.pickup_longitude ?? null },
    ...(hasFreshLocation(pickup, currentTime) ? [{ id: `position-${pickup.id}`, title: `Live position: ${pickup.title}`, latitude: pickup.latitude, longitude: pickup.longitude }] : []),
  ]);
  async function arrive(id: string) {
    setBusy(true); setError('');
    try { const { error } = await getSupabaseClient().rpc('mealshare_arrive_pickup', { tracking_value: id }); if (error) throw error; setNotice('Arrival shared with the donor.'); onChange(); }
    catch { setError('Could not share your arrival. Check that the pickup is still active.'); }
    finally { setBusy(false); }
  }
  return <section className="mt-8" aria-labelledby="pickups-heading">
    <h2 id="pickups-heading" className="text-xl font-bold">{role === 'RUNNER' ? 'Courier pickups' : 'Pickups'}</h2>
    {error && <p role="alert" className="mt-3 text-sm text-paprika">{error}</p>}
    {loadError && <p role="alert" className="mt-3 text-sm text-paprika">{loadError}</p>}
    {clearing && <p role="status" className="mt-3 text-sm">Removing your last shared location…</p>}
    {clearRetry && <div className="mt-3 text-sm"><p role="alert" className="text-paprika">Location sharing stopped, but your last position could not be removed.</p><button type="button" onClick={() => { void removeLocation(clearRetry); }} className="font-semibold text-basil underline">Retry removing location</button></div>}
    {notice && <p role="status" className="mt-3 text-sm text-basil">{notice}</p>}
    {loading ? <p role="status" className="mt-3 text-sm">Loading pickups…</p> : <>
      {readyClaims.length > 0 && <div className="mt-4"><h3 className="font-semibold">Ready to collect</h3><ul className="mt-2 space-y-2">{readyClaims.map(claim => <li key={claim.id} className="rounded-xl border border-ivory-border bg-white p-3"><p className="font-semibold">{claim.title}</p><button type="button" disabled={busy} onClick={() => { void accept(claim.id); }} className="mt-2 rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">On my way</button></li>)}</ul></div>}
      {role === 'RUNNER' && <div className="mt-3"><h3 className="font-semibold">Available jobs</h3>{jobs.length === 0 ? <p className="mt-1 text-sm text-coffee-light">No jobs available right now.</p> : <ul className="mt-2 space-y-2">{jobs.map(job => <li key={job.id} className="rounded-xl border border-ivory-border p-3"><p className="font-semibold">{job.title}</p><p className="text-sm">{job.city}</p><button type="button" onClick={() => { void accept(job.id); }} disabled={busy} className="mt-2 rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Accept pickup</button></li>)}</ul>}</div>}
      <h3 className="mt-4 font-semibold">Your pickups</h3>
      <button type="button" onClick={() => setShowMap(!mapVisible)} className="mt-2 text-sm font-semibold text-basil underline">{mapVisible ? 'Hide pickup map' : 'Show pickup map'}</button>
      {mapVisible && <Suspense fallback={<p role="status" className="mt-3 text-sm text-coffee-light">Loading map…</p>}><ListingMap label="Map of active pickup locations" listings={mapPoints} /></Suspense>}
      {pickups.length === 0 ? <p className="mt-1 text-sm text-coffee-light">No pickups yet.</p> : <ul className="mt-2 space-y-2">{pickups.map(pickup => <li key={pickup.id} className="rounded-xl border border-ivory-border p-3">
        <p className="font-semibold">{pickup.title}</p><p className="text-sm">Status: {pickup.pickup_status.toLowerCase().replaceAll('_', ' ')}</p>
        {role === 'RUNNER' && <><button type="button" onClick={() => setChatId(chatId === pickup.claim_id ? null : pickup.claim_id)} className="mt-1 text-sm font-semibold text-basil underline">{chatId === pickup.claim_id ? 'Hide messages' : 'Messages'}</button>{chatId === pickup.claim_id && <ClaimChat claimId={pickup.claim_id} title={pickup.title} onClose={() => setChatId(null)} />}</>}
        {pickup.pickup_status === 'EN_ROUTE' && pickup.verification_code && pickup.pickup_address && <p className="mt-1 text-sm">Pickup address: {[pickup.pickup_address, pickup.city].filter(Boolean).join(', ')}</p>}
        {pickup.pickup_status === 'EN_ROUTE' && pickup.verification_code && pickup.pickup_address && <a className="mt-1 inline-block text-sm font-semibold text-basil underline" href={`https://www.openstreetmap.org/search?query=${encodeURIComponent([pickup.pickup_address, pickup.city].filter(Boolean).join(', '))}`} target="_blank" rel="noreferrer">Open pickup location</a>}
        {pickup.pickup_status === 'VERIFIED' && <p role="status" className="mt-2 rounded-lg bg-basil p-3 font-semibold text-white">Pickup verified. Collection was confirmed by the donor.</p>}
        {pickup.arrived_at && <p className="mt-2 text-sm text-basil">Arrived at pickup · {new Date(pickup.arrived_at).toLocaleTimeString()}</p>}
        {pickup.pickup_status === 'EN_ROUTE' && pickup.verification_code && !pickup.arrived_at && <button type="button" disabled={busy} onClick={() => { void arrive(pickup.id); }} className="mt-2 rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Arrived at pickup</button>}
        {pickup.pickup_status === 'COLLECTED' && <p className="mt-1 text-sm text-coffee-light">The courier collected the food. Coordinate delivery in messages; the receiver confirms when it arrives.</p>}
        {pickup.pickup_status === 'DELIVERED' && <p className="mt-1 text-sm text-coffee-light">Delivery was confirmed by the receiver.</p>}
        {pickup.dropoff_address && <p className="mt-2 text-sm">Drop-off address: {pickup.dropoff_address}</p>}
        {pickup.needs_follow_up && <p className="mt-2 text-sm text-paprika">Delivery has been awaiting confirmation for over 24 hours. Report an issue if you need help.</p>}
        {capabilities.recovery && (pickup.can_release || pickup.can_unassign) && <div className="mt-2 text-sm">
          {recovery?.id === pickup.id ? <>
            <p>{recovery.action === 'UNASSIGN' ? 'Leave this pickup? The donor and receiver will be notified.' : 'Release this reservation? The other participants will be notified.'}</p>
            <button type="button" disabled={busy} onClick={() => { void recover(pickup.claim_id, recovery.action); }} className="mr-3 font-semibold text-paprika underline disabled:opacity-50">Confirm</button>
            <button type="button" disabled={busy} onClick={() => setRecovery(null)} className="underline">Keep pickup</button>
          </> : <button type="button" onClick={() => setRecovery({ id: pickup.id, action: pickup.can_unassign ? 'UNASSIGN' : 'RELEASE' })} className="font-semibold text-paprika underline">{pickup.can_unassign ? 'Leave pickup' : 'Release reservation'}</button>}
        </div>}
        {capabilities.recovery && pickup.can_reset_code && <button type="button" disabled={busy} onClick={() => { void recover(pickup.claim_id, 'RESET_CODE'); }} className="mt-2 block text-sm font-semibold text-basil underline disabled:opacity-50">Replace locked code</button>}
        {capabilities.incidents && pickup.can_report_incident && <RequestIncident claimId={pickup.claim_id} />}
        {pickup.pickup_status === 'COLLECTED' && role === 'RECEIVER' && <button type="button" disabled={busy} onClick={() => { void confirmReceipt(pickup.id); }} className="mt-2 rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Confirm food received</button>}
        {hasFreshLocation(pickup, currentTime) && pickup.last_location_update && pickup.latitude !== null && pickup.longitude !== null && <p className="mt-1 text-sm">Location: {pickup.latitude.toFixed(5)}, {pickup.longitude.toFixed(5)} · updated {new Date(pickup.last_location_update).toLocaleString()}</p>}
        {pickup.can_clear_location && pickup.can_share_location && (sharingId === pickup.id ? <button type="button" onClick={stopSharing} className="mt-2 block text-sm font-semibold text-basil underline">Stop sharing location</button> : <button type="button" disabled={Boolean(sharingId || clearing || clearRetry)} onClick={() => startSharing(pickup.id)} className="mt-2 block text-sm font-semibold text-basil underline disabled:opacity-50">Share my live location</button>)}
        {pickup.verification_code && <div className="mt-2"><p className="text-sm">Show this code to the donor:</p><p className="font-mono text-2xl font-bold tracking-widest">{pickup.verification_code}</p><HandoverQr code={pickup.verification_code} />{pickup.otp_expires_at && <p className="text-xs text-coffee-light">Expires {new Date(pickup.otp_expires_at).toLocaleString()}</p>}<button type="button" disabled={busy} onClick={() => { void renew(pickup.id); }} className="mt-2 text-sm font-semibold text-basil underline disabled:opacity-50">Issue a new code</button></div>}
        {pickup.donor_can_verify && <form onSubmit={e => { void verify(e, pickup.id); }} className="mt-3"><label className="block text-sm font-semibold">Handover code<input name="code" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required className="mt-1 block w-full rounded-lg border border-ivory-border px-3 py-2" /></label><button disabled={busy} className="mt-2 rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Verify pickup</button></form>}
      </li>)}</ul>}
    </>}
  </section>;
}

