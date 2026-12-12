// Tests the real app and Supabase custom fetch integration with controlled HTTP responses.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');

(async () => {
  const baseUrl = process.env.MEALSHARE_TEST_URL || 'http://127.0.0.1:3015';
  const server = process.env.MEALSHARE_TEST_URL ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '3015', '--strictPort'], { stdio: 'inherit', windowsHide: true });
  let browser;
  try {
    for (let attempt = 0; attempt < 40; attempt++) { try { if ((await fetch(baseUrl)).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 200)); }
    browser = await chromium.launch({ headless: true, executablePath: process.env.MEALSHARE_BROWSER_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
    fs.mkdirSync('artifacts/toasts', { recursive: true });
    for (const mobile of [false, true]) {
      const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      const page = await context.newPage(); page.setDefaultTimeout(10000);
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      let failure = false; let mutations = 0;
      await page.route('**/src/services/firebaseAuth.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `export const getFirebaseAuth=()=>({authStateReady:async()=>{},currentUser:{email:'test@example.com',emailVerified:true,displayName:'Test Receiver'}});export const signInWithFirebaseGoogle=async()=>({});export const signOutFirebase=async()=>{};export const getFirebaseIdToken=async()=>null;` }));
      await page.route('**/src/services/liveUpdates.ts*', route => route.fulfill({ contentType: 'application/javascript', body: 'export const useLiveUpdates=()=>({revision:0,connection:"live"});' }));
      await page.route('**/rest/v1/rpc/**', route => {
        const name = route.request().url().split('/').pop();
        if (name === 'mealshare_update_account') { mutations++; return failure ? route.fulfill({ status: 403, json: { code: '42501', message: 'Internal backend detail should not appear in toast' } }) : route.fulfill({ status: 204, body: '' }); }
        const data = name === 'mealshare_firebase_account' ? { id: '2', full_name: 'Test Receiver', role: 'RECEIVER', requires_role: false }
          : name === 'mealshare_account_details' ? { full_name: 'Test Receiver', city: 'Test city', organization_name: '', phone_number: '' }
          : name === 'mealshare_discovery_preferences' ? { vegetarian: false, nut_free: false, radius_km: 15, alerts: false, latitude: null, longitude: null } : [];
        return route.fulfill({ json: data });
      });
      await page.clock.install();
      await page.goto(`${baseUrl}/#account`);
      await page.getByRole('button', { name: 'Save profile', exact: true }).waitFor();
      const region = page.getByRole('region', { name: 'Action notifications' });
      assert.equal(await region.locator('button').count(), 0, 'initial database reads stay quiet');
      await page.getByLabel('Full name', { exact: true }).fill('Updated Receiver');
      await page.getByRole('button', { name: 'Save profile', exact: true }).click();
      await region.getByRole('status').filter({ hasText: 'Your save was successful.' }).waitFor();
      assert.equal(mutations, 1); assert.equal(await region.getByRole('button', { name: 'Dismiss notification' }).count(), 1);
      await page.screenshot({ path: `artifacts/toasts/${mobile ? 'mobile' : 'desktop'}-save-success.png`, fullPage: true });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      // Close works with keyboard focus and does not steal focus from the save action.
      await region.getByRole('button', { name: 'Dismiss notification' }).focus();
      await page.keyboard.press('Enter');
      assert.equal(await region.locator('button').count(), 0);
      failure = true;
      await page.getByRole('button', { name: 'Save profile', exact: true }).click();
      await region.getByRole('alert').filter({ hasText: 'Could not save your profile.' }).waitFor();
      assert.doesNotMatch(await region.innerText(), /Internal backend/);
      await region.getByRole('button', { name: 'Dismiss notification' }).click();
      failure = false;
      await page.getByRole('button', { name: 'Save profile', exact: true }).click();
      await region.getByRole('status').waitFor();
      // Pause on hover, then resume the remaining dismissal timer.
      await region.locator('.action-toast').hover();
      await page.clock.fastForward(6000);
      assert.equal(await region.getByRole('status').count(), 1);
      await page.mouse.move(800, 10);
      await page.clock.fastForward(5100);
      assert.equal(await region.getByRole('status').count(), 0);
      // Feedback survives route changes because the host is mounted above the app routes.
      await page.getByRole('button', { name: 'Save profile', exact: true }).click();
      await region.getByRole('status').waitFor();
      if (mobile) await page.getByRole('combobox', { name: 'Navigate to' }).selectOption('messages');
      else await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Messages', exact: true }).click();
      assert.equal(await region.getByRole('status').count(), 1);
      assert.deepEqual(errors, []);
      console.log(`PASS ${mobile ? 'mobile' : 'desktop'}: save success, failure, quiet reads, keyboard dismissal, paused expiry, responsive placement, route persistence`);
      await context.close();
    }
  } finally { await browser?.close(); server?.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
