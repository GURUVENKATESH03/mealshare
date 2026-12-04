import { useState, type ReactNode } from 'react';
import heroImage from '../assets/images/hero_surplus_food_1792770776138.jpg';
import { Bell, HeartHandshake, MapPin, Radio, ArrowRight } from 'lucide-react';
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

type Page = 'discover' | 'map' | 'requests' | 'messages' | 'pickups' | 'notifications' | 'donations' | 'account' | 'moderation';

type AccountHomeProps = {
  profile: AccountProfile;
  busy: boolean;
  signOutError: string;
  onSignOut: () => void;
  onNameSaved: (name: string) => void;
};

export function AccountHome({ profile, busy, signOutError, onSignOut, onNameSaved }: AccountHomeProps) {
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState<Page>('discover');
  const [dataSaver, setDataSaver] = useState(() => {
    try {
      const preference = window.localStorage.getItem('mealshare-data-saver');
      if (preference !== null) return preference === 'on';
    } catch { /* Fall back to the browser's preference. */ }
    return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  });
  function toggleDataSaver() {
    const next = !dataSaver;
    setDataSaver(next);
    try { window.localStorage.setItem('mealshare-data-saver', next ? 'on' : 'off'); } catch { /* The preference remains active for this session. */ }
  }
  const refresh = () => setRevision(value => value + 1);
  const isParticipant = profile.role !== 'ADMIN';
  const nav = (label: string, target: Page, icon?: ReactNode) => <button type="button" onClick={() => setPage(target)} aria-current={page === target ? 'page' : undefined} className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-1 py-5 text-sm font-semibold transition ${page === target ? 'border-amber-600 text-coffee-dark' : 'border-transparent text-coffee-light hover:text-coffee-dark'}`}>{icon}{label}</button>;
  return <div className="flex min-h-screen flex-col bg-ivory text-coffee-dark">
    <header className="border-b border-ivory-border bg-ivory"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 px-4 sm:px-6">
      <button type="button" onClick={() => setPage('discover')} className="flex items-center gap-2 py-3 text-xl font-bold" aria-label="FoodSaver home"><span className="rounded-xl bg-basil p-2 text-white"><HeartHandshake size={20} /></span>Food<span className="-ml-2 text-amber-600">Saver</span></button>
      <nav aria-label="Main navigation" className="order-3 flex w-full gap-6 overflow-x-auto md:order-none md:w-auto">{nav('Discover Food','discover')}
        {nav('Live Map', 'map', <MapPin size={16} />)}
        {isParticipant && profile.role !== 'RUNNER' && nav(profile.role === 'DONOR' ? 'Food Requests' : 'My Requests','requests')}
        {profile.role === 'DONOR' && nav('My Donations','donations')}
        {isParticipant && nav('Messages', 'messages')}
        {isParticipant && nav(profile.role === 'RUNNER' ? 'Courier Jobs' : 'Live Tracking','pickups',<Radio size={16} />)}
        {nav('Account', 'account')}
        {profile.role === 'ADMIN' && nav('Safety reports', 'moderation')}
      </nav>
      <div className="flex items-center gap-3"><button type="button" onClick={toggleDataSaver} aria-pressed={dataSaver} className="rounded-lg border border-ivory-border bg-white px-3 py-2 text-sm font-semibold">Data saver {dataSaver ? 'on' : 'off'}</button><button type="button" onClick={() => setPage('notifications')} className="rounded-lg p-2 hover:bg-white" aria-label="View notifications"><Bell size={19} /></button><span className="hidden text-sm font-semibold sm:inline">{profile.full_name} <span className="ml-1 rounded bg-white px-2 py-1 text-xs text-coffee-light">{profile.role === 'RUNNER' ? 'COURIER' : profile.role}</span></span><button type="button" onClick={onSignOut} disabled={busy} className="rounded-lg border border-ivory-border bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50">Sign out</button></div>
    </div>{signOutError && <p role="alert" className="mx-auto max-w-7xl px-4 pb-3 text-sm text-paprika">{signOutError}</p>}</header>
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 sm:px-8">
      {page === 'discover' && <div className="mt-6 space-y-8"><div className="relative rounded-3xl bg-[#1E1611] text-[#FAF7F2] overflow-hidden shadow-md">
              <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                <div className={`${dataSaver ? 'lg:col-span-12' : 'lg:col-span-7'} p-6 sm:p-10 lg:p-12 flex flex-col justify-center`}>
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#D97706] mb-3 font-semibold">
                    <span>Zero Food Waste</span>
                    <span aria-hidden="true">·</span>
                    <span>Community Food Sharing</span>
                  </div>

                  <h1 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-5xl tracking-tight text-white leading-[1.15]" style={{ textWrap: 'balance' }}>
                    Rescue Edible Surplus Food. Feed Communities.
                  </h1>

                  <p className="mt-4 text-sm sm:text-base text-[#D5C9B5] leading-relaxed max-w-xl">
                    FoodSaver connects people with surplus food to local receivers and food pantries. Discover available food and coordinate collection with your community.
                  </p>

                  <div className="mt-8 flex flex-wrap items-center gap-3">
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

                {!dataSaver && <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-full">
                  <img src={heroImage} alt="Community food rescue with fresh bakery and produce crates" className="absolute inset-0 h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#1E1611] via-transparent to-transparent opacity-80" />
                </div>}
              </div>
            </div><AvailableListings role={profile.role} revision={revision} onRequested={refresh} dataSaver={dataSaver} /></div>}
      {page === 'map' && <AvailableListings role={profile.role} revision={revision} onRequested={refresh} openMap={1} dataSaver={dataSaver} />}
      {page === 'requests' && <div className="py-8"><p className="text-xs font-bold uppercase tracking-widest text-amber-600">{profile.role === 'DONOR' ? 'Donor' : 'Receiver'} dashboard</p><h1 className="mt-3 text-3xl font-bold">{profile.role === 'DONOR' ? 'Food Requests' : 'My Surplus Food Requests'}</h1><p className="mt-2 text-coffee-light">Track requests and coordinate pickups with your community.</p><ClaimsPanel role={profile.role} revision={revision} onChange={refresh} /></div>}
      {page === 'messages' && <div className="py-8"><h1 className="text-3xl font-bold">Messages</h1><p className="mt-2 text-coffee-light">Open a request or pickup to view its conversation.</p>{profile.role === 'RUNNER' ? <PickupsPanel role={profile.role} revision={revision} onChange={refresh} /> : <ClaimsPanel role={profile.role} revision={revision} onChange={refresh} />}</div>}
      {page === 'pickups' && <div className="py-8"><h1 className="text-3xl font-bold">{profile.role === 'RUNNER' ? 'Community Courier' : 'Live Tracking'}</h1><p className="mt-2 text-coffee-light">Manage pickups and handover verification.</p><PickupsPanel role={profile.role} revision={revision} onChange={refresh} /></div>}
      {page === 'notifications' && <div className="py-8"><h1 className="text-3xl font-bold">Notifications</h1><NotificationsPanel revision={revision} /></div>}
      {page === 'account' && <AccountOverview profile={profile} revision={revision} onNameSaved={onNameSaved} />}
      {page === 'moderation' && profile.role === 'ADMIN' && <ModerationPanel />}
      {page === 'donations' && profile.role === 'DONOR' && <div className="py-8"><h1 className="text-3xl font-bold">My Donations</h1><DonorListings revision={revision} onChange={refresh} /><DonationForm onCreated={refresh} /><DonorFeedback revision={revision} /></div>}
    </main><footer className="border-t border-ivory-border px-6 py-6 text-center text-xs text-coffee-light">FoodSaver · Community surplus food coordination · Zero waste</footer>
  </div>;
}
