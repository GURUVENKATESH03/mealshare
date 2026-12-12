// Controlled UI integration coverage; hosted publication/RLS must be verified separately.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const baseUrl = process.env.MEALSHARE_TEST_URL || 'http://127.0.0.1:3012';
  const server = process.env.MEALSHARE_TEST_URL ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '3012', '--strictPort'], { stdio: 'inherit', windowsHide: true });
  let browser;
  try {
    for (let attempt = 0; attempt < 40; attempt++) {
      try { if ((await fetch(baseUrl)).ok) break; } catch {}
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    browser = await chromium.launch({ headless: true, executablePath: process.env.MEALSHARE_BROWSER_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
    const output = path.join(process.cwd(), 'artifacts', 'live-experience'); fs.mkdirSync(output, { recursive: true });
    for (const mobile of [false, true]) {
      const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 } });
      const page = await context.newPage(); page.setDefaultTimeout(12000);
      const errors = []; page.on('pageerror', error => errors.push(error.message));
      const calls = [];
      let listings = [];
      let preferences = { vegetarian: false, nut_free: false, radius_km: 3, alerts: false, latitude: null, longitude: null };
      let inbox = [{ claim_id: '10', title: 'Fresh bread', participant_name: 'Sam Donor', last_message: 'Ready to collect', last_message_at: new Date().toISOString(), unread_count: 1 }];
      let messages = [{ id: '1', text: 'Ready to collect', sender_name: 'Sam Donor', mine: false, created_at: new Date().toISOString() }];
      let pickup = { id: '30', claim_id: '10', title: 'Fresh bread', pickup_status: 'EN_ROUTE', pickup_mode: 'SELF', pickup_address: 'Public meeting point', city: 'Test city', verification_code: '123456', otp_expires_at: new Date(Date.now() + 1200000).toISOString(), donor_can_verify: false, can_share_location: true, can_clear_location: true, latitude: 12.01, longitude: 77.01, pickup_latitude: 12, pickup_longitude: 77, last_location_update: new Date().toISOString() };
      await page.route('**/src/services/firebaseAuth.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `export const getFirebaseAuth=()=>({authStateReady:async()=>{},currentUser:{email:'test@example.com',emailVerified:true,displayName:'Test Receiver'}});export const signInWithFirebaseGoogle=async()=>({});export const signOutFirebase=async()=>{};export const getFirebaseIdToken=async()=>null;` }));
      await page.route('**/src/services/supabase.ts*', route => route.fulfill({ contentType: 'application/javascript', body: `
        let handler;
        const client={
          rpc:async(name,params)=>{const response=await fetch('/rest/v1/rpc/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params||{})}); const data=await response.json();return response.ok?{data,error:null}:{data:null,error:data};},
          channel:()=>{window.__channelCount=(window.__channelCount||0)+1;const channel={on:(event,filter,callback)=>{handler=callback;return channel;},subscribe:callback=>{window.__status=callback;queueMicrotask(()=>callback('SUBSCRIBED'));return channel;}};return channel;},
          removeChannel:async()=>{window.__removed=(window.__removed||0)+1;}
        };
        window.__emit=topic=>handler({new:{topic}});export const getSupabaseClient=()=>client;` }));
      await page.route('**/*.tile.openstreetmap.org/**', route => route.abort());
      await page.route('**/rest/v1/rpc/**', async route => {
        const name = route.request().url().split('/').pop(); const params = route.request().postDataJSON(); calls.push({ name, params });
        let data = [];
        if (name === 'mealshare_firebase_account') data = { id: '2', full_name: 'Test Receiver', role: 'RECEIVER', requires_role: false };
        if (name === 'mealshare_live_listings') data = listings;
        if (name === 'mealshare_discovery_preferences') data = preferences;
        if (name === 'mealshare_save_discovery_preferences') { preferences = params.details; data = null; }
        if (name === 'mealshare_account_details') data = { full_name: 'Test Receiver', city: 'Test city', organization_name: null, phone_number: null };
        if (name === 'mealshare_inbox') data = inbox;
        if (name === 'mealshare_claim_messages') data = messages;
        if (name === 'mealshare_mark_chat_read') { inbox[0].unread_count = 0; data = null; }
        if (name === 'mealshare_send_claim_message') { messages.push({ id: String(messages.length + 1), text: params.message_text, mine: true }); data = null; }
        if (name === 'mealshare_live_pickups') data = [pickup];
        if (name === 'mealshare_arrive_pickup') { pickup.arrived_at = new Date().toISOString(); data = null; }
        if (name === 'mealshare_live_claims') data = [{ id: '10', title: 'Fresh bread', receiver_name: 'Test Receiver', status: 'APPROVED', pickup_mode: 'SELF', runner_assigned: false, pickup_started: false, requested_at: new Date().toISOString() }];
        if (name === 'mealshare_my_notifications') data = [{ id: '9', title: 'Food nearby', message: 'Fresh bread nearby', is_read: false, created_at: new Date().toISOString() }];
        return route.fulfill({ json: data });
      });
      await page.addInitScript(() => localStorage.setItem('mealshare-location', JSON.stringify({ latitude: 12, longitude: 77 })));
      await page.goto(baseUrl);
      await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor();
      // Coordinates are deliberately set through the accessible location controls.
      await page.getByRole('button', { name: 'Enter coordinates' }).click();
      await page.getByLabel('Latitude', { exact: true }).fill('12'); await page.getByLabel('Longitude', { exact: true }).fill('77');
      await page.getByRole('button', { name: 'Use coordinates', exact: true }).click();
      await page.getByRole('button', { name: 'Expand to 15 km' }).click();
      assert.equal(await page.getByRole('combobox').filter({ has: page.locator('option[value="15"]') }).last().inputValue(), '15');
      await page.getByRole('button', { name: 'Notify me when food is posted nearby' }).click();
      assert.equal(preferences.alerts, true);
      const navigate = async value => {
        if (mobile) await page.getByRole('combobox', { name: 'Navigate to' }).selectOption(value);
        else await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: value === 'messages' ? /^Messages/ : value === 'account' ? 'Account' : value === 'requests' ? 'My Requests' : value === 'pickups' ? 'Live Tracking' : 'Discover Food', exact: value !== 'messages' }).click();
      };
      listings = [{ id: '99', title: 'Fresh bread', description: 'Donor details', category: 'Bakery', quantity: 1, quantity_unit: 'loaf', city: 'Test city', expiry_time: new Date(Date.now() + 42 * 60000).toISOString(), image_url: null, latitude: 12, longitude: 77, vegetarian: true, nut_free: true }];
      await page.evaluate(() => window.__emit('listings'));
      await page.getByRole('heading', { name: 'Fresh bread', exact: true }).waitFor();
      await page.getByText(/Expires in 4[123]m/).first().waitFor();
      await page.getByRole('button', { name: 'Show map', exact: true }).click();
      await page.locator('.leaflet-control-attribution').waitFor();
      assert.doesNotMatch(await page.locator('.leaflet-control-attribution').innerText(), /Leaflet/);
      assert.match(await page.locator('.leaflet-control-attribution').innerText(), /OpenStreetMap/);
      await page.screenshot({ path: path.join(output, mobile ? 'mobile-discovery.png' : 'desktop-discovery.png'), fullPage: true });
      // A claimed listing disappears without manually pressing Refresh.
      listings = []; await page.evaluate(() => window.__emit('listings'));
      await page.getByRole('heading', { name: 'Fresh bread', exact: true }).waitFor({ state: 'detached' });
      await navigate('messages');
      await page.getByRole('button', { name: /Sam Donor/ }).click();
      await page.getByRole('button', { name: "I'm 5 mins away", exact: true }).click();
      await page.getByText("I'm 5 mins away", { exact: true }).filter({ hasNot: page.locator('button') }).last().waitFor();
      assert.ok(calls.some(call => call.name === 'mealshare_send_claim_message' && call.params.message_text === "I'm 5 mins away"));
      messages.push({ id: '3', text: 'Meet at the gate', mine: false, sender_name: 'Sam Donor' });
      await page.evaluate(() => window.__emit('messages'));
      await page.getByText('Meet at the gate', { exact: true }).waitFor();
      await page.screenshot({ path: path.join(output, mobile ? 'mobile-chat.png' : 'desktop-chat.png'), fullPage: true });
      await page.getByRole('button', { name: 'Close', exact: true }).click();
      await navigate('requests'); await page.getByRole('list', { name: 'Request progress' }).waitFor();
      await page.getByRole('button', { name: 'On my way', exact: true }).click();
      assert.ok(calls.some(call => call.name === 'mealshare_start_pickup'));
      await navigate('pickups');
      await page.getByRole('region', { name: 'Map of active pickup locations' }).waitFor();
      await page.getByRole('img', { name: /QR code containing/ }).waitFor();
      const qr = await page.getByRole('img', { name: /QR code containing/ }).getAttribute('src'); assert.ok(qr.startsWith('data:image/png;base64,'));
      fs.writeFileSync(path.join(output, 'handover-qr.png'), Buffer.from(qr.split(',')[1], 'base64'));
      await page.getByRole('button', { name: 'Arrived at pickup', exact: true }).click();
      await page.getByText('Arrival shared with the donor.').waitFor();
      pickup = { ...pickup, pickup_status: 'VERIFIED', verification_code: null };
      await page.evaluate(() => window.__emit('activity'));
      await page.getByText(/Pickup verified. Collection/).waitFor();
      await navigate('account');
      await page.getByRole('checkbox', { name: 'Vegetarian (donor-declared)', exact: true }).check();
      await page.getByRole('button', { name: 'Save discovery preferences' }).click();
      await page.getByText('Discovery preferences saved.').waitFor();
      assert.equal(preferences.vegetarian, true);
      await navigate('discover');
      listings = [{ id: '98', title: 'Unknown ingredients', expiry_time: new Date(Date.now() + 3600000).toISOString(), latitude: 12, longitude: 77, image_url: null }];
      await page.evaluate(() => window.__emit('listings'));
      await page.waitForTimeout(350);
      assert.equal(await page.getByRole('heading', { name: 'Unknown ingredients', exact: true }).count(), 0);
      // Reconnect must refetch; one channel is shared even while multiple screens observe it.
      assert.equal(await page.evaluate(() => window.__channelCount), 1);
      const before = calls.length; await page.evaluate(() => { window.__status('CHANNEL_ERROR'); window.__status('SUBSCRIBED'); });
      await page.waitForTimeout(500); assert.ok(calls.length > before);
      assert.deepEqual(errors, []);
      await page.getByRole('button', { name: 'Sign out', exact: true }).click();
      await page.waitForTimeout(250);
      assert.equal(await page.evaluate(() => window.__removed), 1, 'sign-out removes the shared realtime channel');
      console.log(`PASS live experience ${mobile ? 'mobile' : 'desktop'}`);
      await context.close();
    }
  } finally { await browser?.close(); server?.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });


