// Controlled frontend integration tests; these do not authenticate against live Google/Supabase.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');

(async () => {
  const baseUrl = process.env.MEALSHARE_TEST_URL || 'http://127.0.0.1:3011';
  const server = process.env.MEALSHARE_TEST_URL ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '3011', '--strictPort'], { stdio: 'inherit', windowsHide: true });
  if (server) {
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      try { if ((await fetch(baseUrl)).ok) { ready = true; break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    if (!ready) { server.kill(); throw new Error('Login QA server did not start'); }
  }
  const browser = await chromium.launch({ headless: true, executablePath: process.env.MEALSHARE_BROWSER_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
  try {
    for (const scenario of ['retry', 'returning', 'popup-blocked', 'session', 'initialization']) {
      const page = await browser.newPage();
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const diagnostics = [];
      page.on('console', message => diagnostics.push(message.text()));
      await page.route('**/src/services/firebaseAuth.ts*', route => route.fulfill({
        contentType: 'application/javascript',
        body: `const user = {email:'test@example.com', emailVerified:true, displayName:'Test User'};
          export const getFirebaseAuth = () => { ${scenario === 'initialization' ? "throw new Error('Firebase settings missing');" : ''} return {authStateReady:async()=>{}, currentUser:${scenario === 'session' ? 'user' : 'null'}}; };
          export const signInWithFirebaseGoogle = async () => { ${scenario === 'popup-blocked' ? "throw {code:'auth/popup-blocked'};" : 'return user;'} };
          export const signOutFirebase = async () => {};
          export const getFirebaseIdToken = async () => 'controlled-test-token';`,
      }));
      let calls = 0;
      await page.route('**/rest/v1/rpc/**', async route => {
        if (!route.request().url().includes('mealshare_firebase_account')) return route.fulfill({ json: [] });
        calls++;
        if ((scenario === 'retry' || scenario === 'session') && calls === 1) {
          return route.fulfill({ status: 403, json: { code: '42501', message: 'permission denied for function mealshare_firebase_account', details: 'controlled backend failure', hint: '' } });
        }
        const details = route.request().postDataJSON();
        return route.fulfill({ json: scenario === 'returning' || details.requested_role
          ? { id: '42', full_name: 'Test User', role: 'RECEIVER', requires_role: false } : null });
      });
      await page.goto(baseUrl);
      if (scenario === 'initialization') {
        await page.getByRole('alert').filter({ hasText: 'Could not start sign-in' }).waitFor();
      } else {
        if (scenario !== 'session') await page.getByRole('button', { name: 'Continue with Google' }).click();
        if (scenario === 'popup-blocked') {
          await page.getByRole('alert').filter({ hasText: 'Allow popups' }).waitFor();
          assert.equal(calls, 0);
        } else if (scenario === 'returning') {
          await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
        } else {
          await page.getByRole('alert').filter({ hasText: 'signed in with Google' }).waitFor();
          assert.ok(diagnostics.some(message => message.includes('42501')));
          await page.getByRole('button', { name: 'Retry account connection' }).click();
          await page.getByRole('heading', { name: 'Complete your profile' }).waitFor();
          assert.equal(await page.getByRole('alert').count(), 0);
          await page.getByLabel('I want to').selectOption('RECEIVER');
          await page.getByRole('button', { name: 'Continue', exact: true }).click();
          await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
          assert.equal(calls, 3);
        }
      }
      assert.deepEqual(errors, []);
      console.log(`PASS login ${scenario}`);
      await page.close();
    }
  } finally { await browser.close(); server?.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
