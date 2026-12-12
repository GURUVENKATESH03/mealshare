import {createRoot} from 'react-dom/client';
import AccountApp from './AccountApp.tsx';
import FirebaseAccountApp from './FirebaseAccountApp.tsx';
import { ActionToaster } from './components/ActionToaster.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<>{import.meta.env.VITE_AUTH_PROVIDER === 'firebase' ? <FirebaseAccountApp /> : <AccountApp />}<ActionToaster /></>);
