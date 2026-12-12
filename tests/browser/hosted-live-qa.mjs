// Explicit opt-in: creates only uniquely tagged temporary QA accounts/data, then removes them.
// Uses real Auth tokens, public RPCs, Realtime, and browser sessions. Never prints credentials/tokens.
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { config } from 'dotenv';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';

if (process.env.MEALSHARE_HOSTED_QA !== '1') throw new Error('Set MEALSHARE_HOSTED_QA=1 to opt in to temporary hosted QA data.');
config({ path: '.env.local', quiet: true });
const url = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const ref = new URL(url).hostname.split('.')[0];
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
const run = randomUUID();
const prefix = `[QA ${run}]`;
const accounts = ['DONOR', 'RECEIVER', 'RECEIVER', 'RUNNER'].map((role, index) => ({ id: randomUUID(), role, email: `mealshare-qa-${run}-${index}@example.invalid`, password: randomBytes(32).toString('base64url'), name: `${prefix} ${index === 2 ? 'Outsider' : role}`, events: [] }));
const [donor, receiver, outsider, runner] = accounts;
const results = [];
let browser, server;
const pass = name => { results.push(name); console.log(`PASS ${name}`); };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const rpc = async (account, name, args = {}) => {
  const { data, error } = await account.client.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.code} ${error.message}`);
  return data;
};
const waitEvent = async (account, topic, after) => {
  const end = Date.now() + 12000;
  while (Date.now() < end) {
    if (account.events.slice(after).some(event => event.topic === topic)) return;
    await sleep(100);
  }
  throw new Error(`No real ${topic} event for ${account.role}`);
};
try {
  await db.connect();
  for (const account of accounts) {
    // Confirmed synthetic accounts: no registration/confirmation email is sent.
    await db.query(`insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change)
      values($1,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',$2,extensions.crypt($3,extensions.gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb,now(),now(),'','','','')`, [account.id, account.email, account.password]);
    await db.query(`insert into auth.identities(user_id,provider_id,provider,identity_data,created_at,updated_at) values($1::uuid,$1::uuid::text,'email',jsonb_build_object('sub',$1::uuid::text,'email',$2::text,'email_verified',true),now(),now())`, [account.id, account.email]);
    account.client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await account.client.auth.signInWithPassword({ email: account.email, password: account.password });
    if (error) throw new Error(`Synthetic account authentication failed: ${error.message}`);
    account.session = data.session;
    account.profile = await rpc(account, 'mealshare_ensure_profile', { requested_name: account.name, requested_role: account.role });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Realtime subscription timed out')), 15000);
      account.channel = account.client.channel(`hosted-qa-${run}-${account.role}-${account.id}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'mealshare_live_signals' }, event => account.events.push(event.new))
        .subscribe((status, error) => {
          if (status === 'SUBSCRIBED') { clearTimeout(timer); resolve(); }
          else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') { clearTimeout(timer); reject(new Error(`Realtime ${status}: ${error?.message || 'unknown'}`)); }
        });
    });
  }
  pass('real Auth sessions and four Realtime subscriptions');
  await rpc(receiver, 'mealshare_save_discovery_preferences', { details: { vegetarian: true, nut_free: true, radius_km: 15, alerts: true, latitude: 0, longitude: 0 } });
  await rpc(outsider, 'mealshare_save_discovery_preferences', { details: { vegetarian: false, nut_free: false, radius_km: 15, alerts: true, latitude: 50, longitude: 0 } });
  const categories = await rpc(donor, 'mealshare_categories');
  const receiverBefore = receiver.events.length;
  const draft = { title: `${prefix} NO REAL FOOD`, description: 'Temporary automated verification. Not a real offer. No pickup.', category_id: categories[0].id, quantity: 1, quantity_unit: 'test item', city: 'QA only', pickup_address: 'QA only — no pickup', latitude: 0, longitude: 0, expiry_time: new Date(Date.now() + 7200000).toISOString(), image_url: null, vegetarian: true, nut_free: true };
  const donationId = await rpc(donor, 'mealshare_publish_food', { details: draft });
  await waitEvent(receiver, 'listings', receiverBefore);
  await waitEvent(receiver, 'notifications', receiverBefore);
  assert.ok((await rpc(receiver, 'mealshare_live_listings')).some(item => item.id === donationId && item.vegetarian && item.nut_free));
  assert.equal((await rpc(receiver, 'mealshare_my_notifications')).filter(item => item.title === 'Food nearby').length, 1);
  assert.equal((await rpc(outsider, 'mealshare_my_notifications')).length, 0);
  pass('published listing streams live and nearby alerts respect radius/declarations');
  const donorBefore = donor.events.length;
  await rpc(receiver, 'mealshare_claim_for_pickup', { donation_id: donationId, pickup_mode: 'SELF' });
  await waitEvent(donor, 'activity', donorBefore);
  const claim = (await rpc(receiver, 'mealshare_live_claims')).find(item => item.title === draft.title);
  await rpc(donor, 'mealshare_review_claim', { claim_id: claim.id, decision: 'APPROVE' });
  assert.ok(!(await rpc(receiver, 'mealshare_live_listings')).some(item => item.id === donationId));
  pass('request/approval events and reserved-listing removal');
  const raceDonation = await rpc(donor, 'mealshare_publish_food', { details: { ...draft, title: `${prefix} RACE NO REAL FOOD` } });
  const race = await Promise.all([receiver, outsider].map(account => account.client.rpc('mealshare_claim_for_pickup', { donation_id: raceDonation, pickup_mode: 'SELF' })));
  assert.equal(race.filter(result => !result.error).length, 1, 'exactly one receiver acquires the first-request lock');
  assert.equal(race.filter(result => result.error?.code === '23505').length, 1);
  assert.ok(!(await rpc(receiver, 'mealshare_live_listings')).some(item => item.id === raceDonation));
  const raceWinner = race[0].error ? outsider : receiver;
  const raceClaim = (await rpc(raceWinner, 'mealshare_live_claims')).find(item => item.title.includes('RACE'));
  await rpc(raceWinner, 'mealshare_cancel_claim', { claim_id: raceClaim.id });
  assert.ok((await rpc(receiver, 'mealshare_live_listings')).some(item => item.id === raceDonation));
  pass('two simultaneous receivers: only one request succeeds; cancellation releases the listing');
  const messageBefore = receiver.events.length;
  await rpc(donor, 'mealshare_send_claim_message', { claim_id: claim.id, message_text: 'QA: ready at the meeting point' });
  await waitEvent(receiver, 'messages', messageBefore);
  const conversation = (await rpc(receiver, 'mealshare_inbox')).find(item => item.claim_id === claim.id);
  assert.equal(conversation.participant_name, donor.name); assert.equal(conversation.unread_count, 1);
  const messages = await rpc(receiver, 'mealshare_claim_messages', { claim_id: claim.id });
  await rpc(receiver, 'mealshare_mark_chat_read', { claim_value: claim.id, last_message_value: messages.at(-1).id });
  assert.equal((await rpc(receiver, 'mealshare_inbox')).find(item => item.claim_id === claim.id).unread_count, 0);
  assert.ok(!(await rpc(outsider, 'mealshare_inbox')).some(item => item.claim_id === claim.id));
  assert.ok((await outsider.client.rpc('mealshare_claim_messages', { claim_id: claim.id })).error);
  const { data: signals, error: signalError } = await outsider.client.from('mealshare_live_signals').select('*');
  assert.ifError(signalError);
  assert.ok(signals.every(item => String(item.recipient) === outsider.profile.id || item.recipient === 0 && item.topic === 'listings'));
  assert.ok((await outsider.client.from('mealshare_live_signals').insert({ topic: 'messages', recipient: receiver.profile.id })).error);
  assert.ok(outsider.events.every(item => String(item.recipient) === outsider.profile.id || item.recipient === 0 && item.topic === 'listings'));
  pass('real chat delivery, unread markers, outsider RPC/RLS isolation and signal forgery rejection');
  await rpc(receiver, 'mealshare_start_pickup', { claim_id: claim.id });
  const pickup = (await rpc(receiver, 'mealshare_live_pickups'))[0];
  assert.match(pickup.verification_code, /^\d{6}$/); assert.equal(pickup.pickup_latitude, 0);
  assert.ok((await outsider.client.rpc('mealshare_arrive_pickup', { tracking_value: pickup.id })).error);
  const locationBefore = donor.events.length;
  await rpc(receiver, 'mealshare_update_pickup_location', { tracking_id: pickup.id, latitude: 0.001, longitude: 0.001 });
  await waitEvent(donor, 'activity', locationBefore);
  assert.equal((await rpc(donor, 'mealshare_live_pickups'))[0].latitude, 0.001);
  await rpc(receiver, 'mealshare_arrive_pickup', { tracking_value: pickup.id });
  await rpc(receiver, 'mealshare_arrive_pickup', { tracking_value: pickup.id });
  assert.equal((await rpc(donor, 'mealshare_my_notifications')).filter(item => item.title === 'Arrived at pickup').length, 1);
  await rpc(receiver, 'mealshare_clear_pickup_location', { tracking_id: pickup.id });
  assert.equal((await rpc(donor, 'mealshare_live_pickups'))[0].latitude, null);
  pass('pickup start, permission checks, live position, idempotent arrival and location clearing');

  // Real browser-to-API-to-database-to-second-browser flow, using the supported Supabase Auth path.
  const baseUrl = 'http://127.0.0.1:3014';
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '3014', '--strictPort'], { windowsHide: true, stdio: 'pipe', env: { ...process.env, VITE_AUTH_PROVIDER: 'supabase' } });
  for (let attempt = 0; attempt < 50; attempt++) { try { if ((await fetch(baseUrl)).ok) break; } catch {} await sleep(200); }
  browser = await chromium.launch({ headless: true, executablePath: process.env.MEALSHARE_BROWSER_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
  const pages = [];
  for (const account of [donor, receiver]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(({ storageKey, session }) => sessionStorage.setItem(storageKey, JSON.stringify(session)), { storageKey: `sb-${ref}-auth-token`, session: account.session });
    const page = await context.newPage(); page.setDefaultTimeout(15000);
    await page.route('**/*.tile.openstreetmap.org/**', route => route.abort());
    await page.goto(`${baseUrl}/#messages`);
    await page.getByRole('button', { name: new RegExp(account === donor ? receiver.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : donor.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).filter({ hasText: draft.title }).click();
    pages.push(page);
  }
  const [donorPage, receiverPage] = pages;
  await donorPage.getByRole('button', { name: "I'm 5 mins away", exact: true }).click();
  await receiverPage.getByText("I'm 5 mins away", { exact: true }).last().waitFor();
  // Assert the text is an incoming message, not merely the quick-reply button.
  await receiverPage.getByRole('dialog').locator('li').filter({ hasText: "I'm 5 mins away" }).waitFor();
  await receiverPage.getByRole('button', { name: 'Close', exact: true }).click();
  await receiverPage.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Live Tracking', exact: true }).click();
  await receiverPage.getByRole('img', { name: /QR code containing/ }).waitFor();
  const verifiedBefore = receiver.events.length;
  assert.equal((await rpc(donor, 'mealshare_verify_pickup', { tracking_id: pickup.id, entered_code: pickup.verification_code })).status, 'VERIFIED');
  await waitEvent(receiver, 'activity', verifiedBefore);
  await receiverPage.getByText(/Pickup verified. Collection/).waitFor();
  await mkdir('artifacts/hosted-live-qa', { recursive: true });
  await receiverPage.screenshot({ path: 'artifacts/hosted-live-qa/verified-pickup.png', fullPage: true });
  await donorPage.screenshot({ path: 'artifacts/hosted-live-qa/live-chat.png', fullPage: true });
  pass('two real browsers: quick reply streams to recipient and verified pickup transitions without reload');

  // Courier path exercises the same projections and recipient invalidations.
  const courierDonation = await rpc(donor, 'mealshare_publish_food', { details: { ...draft, title: `${prefix} COURIER NO REAL FOOD` } });
  await rpc(receiver, 'mealshare_claim_for_pickup', { donation_id: courierDonation, pickup_mode: 'RUNNER' });
  const courierClaim = (await rpc(receiver, 'mealshare_live_claims')).find(item => item.title.includes('COURIER'));
  await rpc(donor, 'mealshare_review_claim', { claim_id: courierClaim.id, decision: 'APPROVE' });
  assert.ok((await rpc(runner, 'mealshare_runner_jobs')).some(item => item.id === courierClaim.id));
  await rpc(runner, 'mealshare_start_pickup', { claim_id: courierClaim.id });
  const runnerPickup = (await rpc(runner, 'mealshare_live_pickups'))[0];
  await rpc(runner, 'mealshare_arrive_pickup', { tracking_value: runnerPickup.id });
  await rpc(donor, 'mealshare_verify_pickup', { tracking_id: runnerPickup.id, entered_code: runnerPickup.verification_code });
  assert.equal((await rpc(receiver, 'mealshare_live_pickups')).find(item => item.id === runnerPickup.id).pickup_status, 'COLLECTED');
  pass('courier assignment, arrival and donor-verified collection');
  const readyDonation = await rpc(donor, 'mealshare_publish_food', { details: { ...draft, title: `${prefix} READY NO REAL FOOD` } });
  await rpc(receiver, 'mealshare_claim_for_pickup', { donation_id: readyDonation, pickup_mode: 'SELF' });
  const readyClaim = (await rpc(receiver, 'mealshare_live_claims')).find(item => item.title.includes('READY'));
  await rpc(donor, 'mealshare_review_claim', { claim_id: readyClaim.id, decision: 'APPROVE' });
  await receiverPage.getByRole('button', { name: 'On my way', exact: true }).click();
  await receiverPage.getByRole('img', { name: /QR code containing/ }).waitFor();
  assert.ok((await rpc(receiver, 'mealshare_live_pickups')).some(item => item.claim_id === readyClaim.id && item.pickup_status === 'EN_ROUTE'));
  pass('Live Tracking starts an approved self-collection with one tap');
  await db.query('begin');
  try {
    const firebaseSubject = `qa-${run}`;
    await db.query('insert into mealshare_private.firebase_identities(firebase_subject,profile_id) values($1,$2)', [firebaseSubject, receiver.profile.id]);
    await db.query("select set_config('request.jwt.claims',$1,true)", [JSON.stringify({ iss: `https://securetoken.google.com/${process.env.VITE_FIREBASE_PROJECT_ID}`, aud: process.env.VITE_FIREBASE_PROJECT_ID, sub: firebaseSubject, email: receiver.email, email_verified: true, firebase: { sign_in_provider: 'google.com' } })]);
    await db.query('set local role anon');
    const response = await db.query('select public.mealshare_discovery_preferences() preferences, public.mealshare_inbox() inbox');
    assert.equal(response.rows[0].preferences.vegetarian, true);
    assert.ok(response.rows[0].inbox.length > 0);
  } finally { await db.query('rollback'); }
  pass('Firebase identity claims remain compatible with new RPC authorization (rolled back)');
} finally {
  await browser?.close(); server?.kill();
  for (const account of accounts) { await account.client?.removeAllChannels(); if (account.session) await account.client.auth.signOut(); }
  // Scope every cleanup to the exact UUIDs/emails created by this run; never delete pre-existing data.
  if (!db.ended && db._connected) {
    await db.query('begin');
    try {
      const ids = (await db.query('select profile_id from public.mealshare_auth_profiles where auth_user_id=any($1::uuid[])', [accounts.map(account => account.id)])).rows.map(row => row.profile_id);
      await db.query('delete from public.messages where conversation_id in (select id from public.conversations where donor_id=any($1::bigint[]) or receiver_id=any($1::bigint[]))', [ids]);
      await db.query('delete from public.conversations where donor_id=any($1::bigint[]) or receiver_id=any($1::bigint[])', [ids]);
      await db.query('delete from public.pickup_tracking where donation_request_id in (select id from public.donation_requests where receiver_id=any($1::bigint[]) or donation_id in (select id from public.donations where donor_id=any($1::bigint[])))', [ids]);
      await db.query('delete from public.donation_requests where receiver_id=any($1::bigint[]) or donation_id in (select id from public.donations where donor_id=any($1::bigint[]))', [ids]);
      await db.query('delete from public.donations where donor_id=any($1::bigint[])', [ids]);
      if (ids.length) await db.query("select mealshare_private.signal_live('listings',0)");
      await db.query('delete from public.notifications where user_id=any($1::bigint[])', [ids]);
      await db.query('delete from public.audit_logs where user_id=any($1::bigint[])', [ids]);
      await db.query('delete from public.mealshare_live_signals where recipient=any($1::bigint[])', [ids]);
      await db.query('delete from auth.users where id=any($1::uuid[]) and email=any($2::text[])', [accounts.map(account => account.id), accounts.map(account => account.email)]);
      await db.query('delete from public.profiles where id=any($1::bigint[]) and email=any($2::text[])', [ids, accounts.map(account => account.email)]);
      await db.query('commit');
      console.log('PASS temporary QA accounts, sessions and application data removed');
    } catch (error) { await db.query('rollback'); throw error; }
  }
  await db.end();
  await mkdir('artifacts/hosted-live-qa', { recursive: true });
  await writeFile('artifacts/hosted-live-qa/results.json', JSON.stringify({ run, checks: results, completed: results.length === 10, timestamp: new Date().toISOString() }, null, 2));
}
