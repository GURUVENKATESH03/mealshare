import { usePilotCapabilities } from '../services/pilotCapabilities.ts';
import { useEffect, useState, type FormEvent } from 'react';
import { cancelClaim, getMyClaims, recoverPickup, reviewClaim, startPickup, type ClaimSummary } from '../services/marketplace.ts';
import { ClaimChat } from './ClaimChat.tsx';
import { RequestIncident } from './RequestIncident.tsx';
import { getSupabaseClient } from '../services/supabase.ts';
import { RequestProgress } from './RequestProgress.tsx';
import { useLiveUpdates } from '../services/liveUpdates.ts';

export function ClaimsPanel({ role, revision, onChange }: { role: string; revision: number; onChange: () => void }) {
  const capabilities = usePilotCapabilities();
  const [claims, setClaims] = useState<ClaimSummary[]>([]);
  const { revision: liveRevision } = useLiveUpdates(['activity']);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [chatClaimId, setChatClaimId] = useState<string | null>(null);
  const [ratingId, setRatingId] = useState<string | null>(null);
  const [releaseId, setReleaseId] = useState<string | null>(null);
  const [score, setScore] = useState('5');
  const [feedbackText, setReview] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'closed'>('all');
  const visibleClaims = claims.filter(claim => statusFilter === 'all' || (statusFilter === 'active' && ['PENDING', 'APPROVED'].includes(claim.status)) || (statusFilter === 'completed' && claim.status === 'COMPLETED') || (statusFilter === 'closed' && ['REJECTED', 'CANCELLED'].includes(claim.status)));

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    getMyClaims().then(result => { if (active) setClaims(result); })
      .catch(() => { if (active) setError('Could not load requests.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision, liveRevision]);

  async function review(id: string, decision: 'APPROVE' | 'REJECT') {
    setProcessing(id); setError(''); setMessage('');
    try { await reviewClaim(id, decision); setMessage(decision === 'APPROVE' ? 'Request approved.' : 'Request rejected.'); onChange(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not update the request.'); }
    finally { setProcessing(null); }
  }
  async function start(id: string) {
    setProcessing(id); setError(''); setMessage('');
    try { await startPickup(id); setMessage('Pickup started. Find your handover code under Live Tracking.'); onChange(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not start pickup. It may already be active.'); }
    finally { setProcessing(null); }
  }
  async function cancel(id: string) {
    setProcessing(id); setError(''); setMessage('');
    try { await cancelClaim(id); setMessage('Request cancelled.'); onChange(); }
    catch { setError('Could not cancel the request. An active pickup cannot be cancelled here.'); }
    finally { setProcessing(null); }
  }
  async function changePickup(id: string, action: 'RELEASE' | 'COLLECT_SELF') {
    setProcessing(id); setError(''); setMessage('');
    try {
      await recoverPickup(id, action);
      setReleaseId(null);
      setMessage(action === 'RELEASE' ? 'Reservation released.' : 'Pickup changed to self collection.');
      onChange();
    } catch {
      setError('Could not update this reservation. The pickup status may have changed.');
    } finally {
      setProcessing(null);
    }
  }

  async function rate(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault(); setProcessing(id); setError(''); setMessage('');
    const { error: requestError } = await getSupabaseClient().rpc('mealshare_rate_completed_claim', { claim_id: id, score: Number(score), review_text: feedbackText });
    if (requestError) setError('Could not save feedback.');
    else { setMessage('Feedback saved.'); setRatingId(null); setReview(''); setScore('5'); }
    setProcessing(null);
  }
  return <section className="mt-8" aria-labelledby="requests-heading">
    <h2 id="requests-heading" className="text-xl font-bold text-coffee-dark">{role === 'DONOR' ? 'Requests for your food' : 'Your requests'}</h2>
    {message && <p role="status" className="mt-3 text-sm text-basil">{message}</p>}
    {error && <p role="alert" className="mt-3 text-sm text-paprika">{error}</p>}
    {!loading && claims.length > 0 && <label className="mt-3 block text-sm font-semibold">Show <select value={statusFilter} onChange={event => setStatusFilter(event.target.value as typeof statusFilter)} className="ml-2 rounded-lg border border-ivory-border bg-white p-2"><option value="all">All requests</option><option value="active">Active</option><option value="completed">Completed</option><option value="closed">Cancelled or rejected</option></select></label>}
    {loading ? <p role="status" className="mt-3 text-sm">Loading requests…</p> : error && claims.length === 0 ? null : claims.length === 0 ? <p className="mt-3 text-sm text-coffee-light">No requests yet.</p> :
      visibleClaims.length === 0 ? <p className="mt-3 text-sm text-coffee-light">No requests match this filter.</p> : <ul className="mt-3 space-y-3">{visibleClaims.map(claim => <li key={claim.id} className="rounded-xl border border-ivory-border p-4">
        <h3 className="font-bold">{claim.title}</h3>
        {role === 'DONOR' && <p className="mt-1 text-sm">Requested by {claim.receiver_name}</p>}
        <RequestProgress status={claim.status} started={claim.pickup_started} pickupStatus={claim.pickup_status} />
        <p className="mt-1 text-xs text-coffee-light">{claim.status === 'PENDING' ? (role === 'DONOR' ? 'Review this request below.' : 'Waiting for the donor to review your request.') : claim.status === 'APPROVED' ? (claim.pickup_started ? 'Pickup has started. Open Live Tracking for handover details.' : claim.pickup_mode === 'RUNNER' ? (claim.runner_assigned ? 'A courier has been assigned.' : 'Waiting for a community courier to accept the pickup.') : (role === 'DONOR' ? 'Waiting for the receiver to start pickup.' : 'Approved. Start pickup when you are ready to collect.')) : claim.status === 'COMPLETED' ? 'The donor verified the food collection.' : 'This request is closed.'}</p>
        {claim.requested_at && <p className="mt-1 text-xs text-coffee-light">Requested {new Date(claim.requested_at).toLocaleString()}</p>}
        <p className="mt-1 text-sm">Pickup: {claim.pickup_mode === 'RUNNER' ? 'Community courier' : 'Self collection'}</p>
        <button type="button" onClick={() => setChatClaimId(chatClaimId === claim.id ? null : claim.id)} className="mt-2 block text-sm font-semibold text-basil underline">{chatClaimId === claim.id ? 'Hide messages' : 'Messages'}</button>
        {chatClaimId === claim.id && <ClaimChat claimId={claim.id} title={claim.title} onClose={() => setChatClaimId(null)} />}
        {role === 'RECEIVER' && claim.status === 'COMPLETED' && (ratingId === claim.id ? <form onSubmit={event => { void rate(event, claim.id); }} className="mt-3 space-y-2"><label className="block text-sm font-semibold">Rating<select value={score} onChange={event => setScore(event.target.value)} className="ml-2 rounded-lg border border-ivory-border p-2">{[5,4,3,2,1].map(value => <option key={value} value={value}>{value} of 5</option>)}</select></label><label className="block text-sm font-semibold">Feedback (optional)<textarea maxLength={1000} value={feedbackText} onChange={event => setReview(event.target.value)} className="mt-1 block w-full rounded-lg border border-ivory-border p-2" /></label><button disabled={processing !== null} className="rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white">Save feedback</button><button type="button" onClick={() => setRatingId(null)} className="ml-3 text-sm underline">Cancel</button></form> : <button type="button" onClick={() => { setRatingId(claim.id); setReview(''); setScore('5'); }} className="mt-2 block text-sm font-semibold text-basil underline">Give feedback</button>)}
        {role === 'RECEIVER' && claim.status === 'APPROVED' && claim.pickup_mode === 'SELF' && !claim.pickup_started && <button type="button" disabled={processing !== null} onClick={() => { void start(claim.id); }} className="mt-3 rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">On my way</button>}
        {role === 'RECEIVER' && ['PENDING', 'APPROVED'].includes(claim.status) && !claim.pickup_started && <button type="button" disabled={processing !== null} onClick={() => { void cancel(claim.id); }} className="ml-2 mt-3 rounded-lg border border-ivory-border px-3 py-2 text-sm font-semibold disabled:opacity-50">Cancel request</button>}
        {capabilities.recovery && claim.can_release && <div className="mt-2 text-sm">
          {releaseId === claim.id ? <>
            <p>Release this reservation? The receiver will be notified.</p>
            <button type="button" disabled={processing !== null} onClick={() => { void changePickup(claim.id, 'RELEASE'); }} className="mr-3 font-semibold text-paprika underline disabled:opacity-50">Confirm release</button>
            <button type="button" disabled={processing !== null} onClick={() => setReleaseId(null)} className="underline">Keep reservation</button>
          </> : <button type="button" onClick={() => setReleaseId(claim.id)} className="font-semibold text-paprika underline">Release reservation</button>}
        </div>}
        {capabilities.recovery && claim.can_collect_self && <button type="button" disabled={processing !== null} onClick={() => { void changePickup(claim.id, 'COLLECT_SELF'); }} className="mt-2 block text-sm font-semibold text-basil underline disabled:opacity-50">Collect it myself</button>}
        {capabilities.incidents && claim.can_report_incident && <RequestIncident claimId={claim.id} />}
        {role === 'DONOR' && claim.status === 'PENDING' && <div className="mt-3 flex gap-2">
          <button type="button" disabled={processing !== null} onClick={() => { void review(claim.id, 'APPROVE'); }} className="rounded-lg bg-basil px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve</button>
          <button type="button" disabled={processing !== null} onClick={() => { void review(claim.id, 'REJECT'); }} className="rounded-lg border border-ivory-border px-3 py-2 text-sm font-semibold disabled:opacity-50">Reject</button>
        </div>}
      </li>)}</ul>}
  </section>;
}

