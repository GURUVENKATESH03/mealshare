import { lazy, Suspense } from 'react';
import {createRoot} from 'react-dom/client';
import AccountApp from './AccountApp.tsx';
import FirebaseAccountApp from './FirebaseAccountApp.tsx';
import { ActionToaster } from './components/ActionToaster.tsx';
import './index.css';

const PracticePickup = lazy(() => import('./components/PracticePickup.tsx').then(module => ({ default: module.PracticePickup })));
const practice = new URLSearchParams(window.location.search).get('practice') === 'pickup';

createRoot(document.getElementById('root')!).render(practice
  ? <Suspense fallback={<p role="status">Loading practice pickup…</p>}><PracticePickup /></Suspense>
  : <>{import.meta.env.VITE_AUTH_PROVIDER === 'firebase' ? <FirebaseAccountApp /> : <AccountApp />}
    <footer className="mx-auto max-w-7xl px-4 py-4"><a href="?practice=pickup" className="text-sm font-semibold text-basil underline">Practice a pickup</a></footer>
    <ActionToaster /></>);
