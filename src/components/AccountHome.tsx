import heroImage from '../assets/images/hero_surplus_food_1792770776138.jpg';
import { useEffect, useState, type ReactNode } from 'react';
import { RecoveryBoundary } from './RecoveryBoundary.tsx';
import { SafetyContact } from './SafetyContact.tsx';
import { Bell, HeartHandshake, MapPin, Radio } from 'lucide-react';
import type { AccountProfile } from '../services/auth.ts';
import { AvailableListings } from './AvailableListings.tsx';
import { ClaimsPanel } from './ClaimsPanel.tsx';
import { PickupsPanel } from './PickupsPanel.tsx';
import { NotificationsPanel } from './NotificationsPanel.tsx';
import { DonorListings } from './DonorListings.tsx';
import { DonationForm } from './DonationForm.tsx';
import { AccountOverview } from './AccountOverview.tsx';
import { ModerationPanel } from './ModerationPanel.tsx';
import { DonorFeedback } from './DonorFeedback.tsx';
import { MessagesInbox } from './MessagesInbox.tsx';
import { getInbox } from '../services/inbox.ts';
import { getSupabaseClient } from '../services/supabase.ts';
import { useLiveUpdates } from '../services/liveUpdates.ts';

type Page = 'discover' | 'map' | 'requests' | 'messages' | 'pickups' | 'notifications' | 'donations' | 'account' | 'moderation';
const pages: Page[] = ['discover', 'map', 'requests', 'messages', 'pickups', 'notifications', 'donations', 'account', 'moderation'];
function homeFor(role: AccountProfile['role']): Page {
  switch (role) {
    case 'DONOR': return 'donations';
    case 'RUNNER': return 'pickups';
    case 'ADMIN': return 'moderation';
    default: return 'discover';
  }
}
function pageFromHash(home: Page): Page {
  const candidate = window.location.hash.slice(1) as Page;
  return pages.includes(candidate) ? candidate : home;
}

type AccountHomeProps = {
  profile: AccountProfile;
  busy: boolean;
  signOutError: string;
  onSignOut: () => void;
  onNameSaved: (name: string) => void;
  onRoleSaved: (role: 'DONOR' | 'RECEIVER') => void;
};

export function AccountHome({ profile, busy, signOutError, onSignOut, onNameSaved, onRoleSaved }: AccountHomeProps) {
  const [revision, setRevision] = useState(0);
  const home = homeFor(profile.role);
  const [page, setCurrentPage] = useState<Page>(() => pageFromHash(home));
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const { revision: liveRevision } = useLiveUpdates(['messages', 'notifications', 'activity']);
  useEffect(() => {
    let active = true;
    if (profile.role !== 'ADMIN') void getInbox().then(items => { if (active) setUnreadMessages(items.reduce((sum, item) => sum + item.unread_count, 0)); }).catch(() => {});
    void getSupabaseClient().rpc('mealshare_my_notifications').then(({ data, error }) => { if (active && !error && Array.isArray(data)) setUnreadNotifications(data.filter(item => !item.is_read).length); });
    return () => { active = false; };
  }, [liveRevision, revision, profile.id, profile.role]);
  useEffect(() => {
    // Remove the obsolete preference left by earlier versions of the app.
    try { window.localStorage.removeItem('mealshare-data-saver'); } catch { /* Storage may be unavailable. */ }
  }, []);
  const allowed = (candidate: Page) => candidate !== 'donations' || profile.role === 'DONOR';
  const canOpen = (candidate: Page) => allowed(candidate) && (candidate !== 'moderation' || profile.role === 'ADMIN') && (candidate !== 'requests' || (profile.role !== 'ADMIN' && profile.role !== 'RUNNER')) && (!['messages', 'pickups'].includes(candidate) || profile.role !== 'ADMIN');
  useEffect(() => {
    const onHistory = () => setCurrentPage(pageFromHash(home));
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
  }, [home]);
  useEffect(() => {
    if (!canOpen(page)) { window.history.replaceState(null, '', '#' + home); setCurrentPage(home); }
  }, [page, profile.role]);
  function setPage(next: Page) {
    if (next !== page) window.history.pushState(null, '', `#${next}`);
    setCurrentPage(next);
  }
  const refresh = () => setRevision(value => value + 1);
  const isParticipant = profile.role !== 'ADMIN';
  const nav = (label: string, target: Page, icon?: ReactNode) => <button type="button" onClick={() => setPage(target)} aria-current={page === target ? 'page' : undefined} className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-1 py-5 text-sm font-semibold transition ${page === target ? 'border-amber-600 text-coffee-dark' : 'border-transparent text-coffee-light hover:text-coffee-dark'}`}>{icon}{label}</button>;
  return <div className="app-shell flex min-h-[100dvh] flex-col bg-ivory text-coffee-dark">
    <header className="border-b border-ivory-border bg-ivory"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-2 px-4 sm:gap-x-6 sm:px-6">
      <button type="button" onClick={() => setPage(home)} className="flex items-center gap-2 py-3 text-lg font-bold sm:text-xl" aria-label="FoodSaver home"><span className="rounded-xl bg-basil p-2 text-white"><HeartHandshake size={20} /></span>Food<span className="-ml-2 text-amber-600">Saver</span></button>
      <nav aria-label="Main navigation" className="hidden items-center gap-6 overflow-x-auto md:flex">{nav('Discover Food','discover')}
        {nav('Live Map', 'map', <MapPin size={16} />)}
        {isParticipant && profile.role !== 'RUNNER' && nav(profile.role === 'DONOR' ? 'Food Requests' : 'My Requests','requests')}
        {profile.role === 'DONOR' && nav('My Donations','donations')}
        {isParticipant && <div className="flex items-center gap-1">{nav('Messages', 'messages')}{unreadMessages > 0 && <span aria-label={`${unreadMessages} unread messages`} className="rounded-full bg-basil px-2 py-0.5 text-xs font-bold text-white">{unreadMessages}</span>}</div>}
        {isParticipant && nav(profile.role === 'RUNNER' ? 'Courier Jobs' : 'Live Tracking','pickups',<Radio size={16} />)}
        {nav('Account', 'account')}
        {profile.role === 'ADMIN' && nav('Safety reports', 'moderation')}
      </nav>
      <div className="flex items-center gap-3"><button type="button" onClick={() => setPage('notifications')} className="rounded-lg p-2 hover:bg-white" aria-label={`View notifications${unreadNotifications ? ` (${unreadNotifications} unread)` : ''}`}><Bell size={19} />{unreadNotifications > 0 && <span className="ml-1 rounded-full bg-basil px-1.5 py-0.5 text-xs font-bold text-white">{unreadNotifications}</span>}</button><span className="hidden text-sm font-semibold sm:inline">{profile.full_name} <span className="ml-1 rounded bg-white px-2 py-1 text-xs text-coffee-light">{profile.role === 'RUNNER' ? 'COURIER' : profile.role}</span></span><button type="button" onClick={onSignOut} disabled={busy} className="rounded-lg border border-ivory-border bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50">Sign out</button></div>
      <label className="order-3 block w-full pb-3 md:hidden"><span className="sr-only">Navigate to</span><select value={page} onChange={event => setPage(event.target.value as Page)} className="w-full rounded-xl border border-ivory-border bg-white px-3 py-3 text-sm font-semibold text-coffee-dark"><option value="discover">Discover Food</option><option value="map">Live Map</option>{isParticipant && profile.role !== 'RUNNER' && <option value="requests">{profile.role === 'DONOR' ? 'Food Requests' : 'My Requests'}</option>}{profile.role === 'DONOR' && <option value="donations">My Donations</option>}{isParticipant && <option value="messages">Messages{unreadMessages ? ` (${unreadMessages} unread)` : ''}</option>}{isParticipant && <option value="pickups">{profile.role === 'RUNNER' ? 'Courier Jobs' : 'Live Tracking'}</option>}<option value="notifications">Notifications</option><option value="account">Account</option>{profile.role === 'ADMIN' && <option value="moderation">Safety reports</option>}</select></label>
    </div>{signOutError && <p role="alert" className="mx-auto max-w-7xl px-4 pb-3 text-sm text-paprika">{signOutError}</p>}</header>
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 sm:px-8">
      <RecoveryBoundary key={page} message="This page could not load. You can retry it or choose another page.">
      {page === 'discover' && <div className="mt-6 space-y-8"><div className="relative rounded-3xl bg-[#1E1611] text-[#FAF7F2] overflow-hidden shadow-md">
              <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-7 p-5 sm:p-10 lg:p-12 flex flex-col justify-center">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D97706] mb-3 font-semibold">
                    <span>Zero Food Waste</span>
                    <span aria-hidden="true">·</span>
                    <span>Community Food Sharing</span>
                  </div>

                  <h1 className="font-display font-extrabold text-2xl sm:text-4xl lg:text-5xl tracking-tight text-white leading-[1.15]" style={{ textWrap: 'balance' }}>
                    Rescue Edible Surplus Food. Feed Communities.
                  </h1>

                  <p className="mt-4 text-sm sm:text-base text-[#D5C9B5] leading-relaxed max-w-xl">
                    FoodSaver connects people with surplus food to local receivers and food pantries. Discover available food and coordinate collection with your community.
                  </p>

                  <div className="mt-5 sm:mt-8 flex flex-wrap items-center gap-3">
                    <button
                      onClick={() => setPage('map')}
                      className="px-5 py-2.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-semibold shadow-xs transition-colors flex items-center gap-2"
                    >
                      <MapPin className="w-4 h-4" />
                      Explore Live Map
                    </button>

                    {profile.role === 'DONOR' ? (
                      <button
                        onClick={() => setPage('donations')}
                        className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/20 transition-colors"
                      >
                        + Post Surplus Food
                      </button>
                    ) : (
                      <button
                        onClick={() => {
                          const el = document.getElementById('available-heading');
                          el?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/20 transition-colors"
                      >
                        Browse Available Food
                      </button>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-5 relative min-h-[160px] sm:min-h-[260px] lg:min-h-full">
                  <img src={heroImage} alt="Community food rescue with fresh bakery and produce crates" className="absolute inset-0 h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#1E1611] via-transparent to-transparent opacity-80" />
                </div>
              </div>
            </div><AvailableListings role={profile.role} revision={revision} onRequested={refresh} /></div>}
      {page === 'map' && <AvailableListings role={profile.role} revision={revision} onRequested={refresh} openMap={1} />}
      {page === 'requests' && <div className="py-8"><p className="text-xs font-bold uppercase tracking-widest text-amber-600">{profile.role === 'DONOR' ? 'Donor' : 'Receiver'} dashboard</p><h1 className="mt-3 text-3xl font-bold">{profile.role === 'DONOR' ? 'Food Requests' : 'My Surplus Food Requests'}</h1><p className="mt-2 text-coffee-light">Track requests and coordinate pickups with your community.</p><ClaimsPanel role={profile.role} revision={revision} onChange={refresh} /></div>}
      {page === 'messages' && <div className="py-8"><h1 className="text-3xl font-bold">Messages</h1><p className="mt-2 text-coffee-light">Coordinate food collections with your community.</p><MessagesInbox /></div>}
      {page === 'pickups' && <div className="py-8"><h1 className="text-3xl font-bold">{profile.role === 'RUNNER' ? 'Community Courier' : 'Live Tracking'}</h1><p className="mt-2 text-coffee-light">Manage pickups and handover verification.</p><PickupsPanel role={profile.role} revision={revision} onChange={refresh} /></div>}
      {page === 'notifications' && <div className="py-8"><h1 className="text-3xl font-bold">Notifications</h1><NotificationsPanel revision={revision} /></div>}
      {page === 'account' && <AccountOverview profile={profile} revision={revision} onNameSaved={onNameSaved} onRoleSaved={onRoleSaved} />}
      {page === 'moderation' && profile.role === 'ADMIN' && <ModerationPanel />}
      {page === 'donations' && profile.role === 'DONOR' && <div className="py-8"><h1 className="text-3xl font-bold">My Donations</h1><DonorListings revision={revision} onChange={refresh} /><DonationForm onCreated={refresh} /><DonorFeedback revision={revision} /></div>}
      </RecoveryBoundary>
    </main><footer className="border-t border-ivory-border px-6 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center text-xs text-coffee-light"><SafetyContact /> FoodSaver · Community surplus food coordination · Zero waste</footer>
  </div>;
}

