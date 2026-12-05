import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AccountHome } from '../../src/components/AccountHome.tsx';
import type { AccountProfile } from '../../src/services/auth.ts';
import '../../src/index.css';

function Harness() {
  const role = new URLSearchParams(location.search).get('role') === 'DONOR' ? 'DONOR' : 'RECEIVER';
  const [profile, setProfile] = useState<AccountProfile>({ id: '1', full_name: 'Test user', role });
  return <AccountHome profile={profile} busy={false} signOutError="" onSignOut={() => {}} onNameSaved={name => setProfile(value => ({ ...value, full_name: name }))} onRoleSaved={next => setProfile(value => ({ ...value, role: next }))} />;
}
createRoot(document.getElementById('root')!).render(<Harness />);
