// Start Vite, then run this script. Override the port or Chrome executable through the environment if needed.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.MEALSHARE_BROWSER_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
  const output = path.join(process.cwd(), 'artifacts', 'browser-qa');
  fs.mkdirSync(output, { recursive: true });
  const listing = { id: '99', title: 'QA bread', description: 'Packaged bread', category: 'Bakery', quantity: 2, quantity_unit: 'packs', city: 'Test city', expiry_time: '2099-01-01T12:00:00Z', image_url: null, latitude: 12.98, longitude: 77.59, donor_name: 'Test donor' };
  for (const scenario of [
    { name: 'desktop', viewport: { width: 1440, height: 900 }, rows: [listing] },
    { name: 'mobile', viewport: { width: 375, height: 812 }, rows: [listing] },
    { name: 'empty', viewport: { width: 375, height: 812 }, rows: [] },
    { name: 'denied', viewport: { width: 375, height: 812 }, rows: [listing], denied: true },
    ...['unsupported', 'unavailable', 'geo-timeout', 'dismissed', 'insecure'].map(geo => ({ name: geo, viewport: { width: 375, height: 812 }, rows: [listing], geo })),
    ...[400, 401, 403, 404, 500].map(status => ({ name: `error-${status}`, viewport: { width: 375, height: 812 }, status })),
    { name: 'malformed', viewport: { width: 375, height: 812 }, malformed: true },
    { name: 'timeout', viewport: { width: 375, height: 812 }, timeout: true },
    { name: 'slow', viewport: { width: 375, height: 812 }, rows: [listing], delay: 3500 },
  ]) {
    const context = await browser.newContext({ viewport: scenario.viewport, geolocation: { latitude: 12.97, longitude: 77.59 }, permissions: scenario.denied ? [] : ['geolocation'] });
    const page = await context.newPage();
    await page.route('**/src/services/liveUpdates.ts*', route => route.fulfill({ contentType: 'application/javascript', body: 'export const useLiveUpdates=()=>({revision:0,connection:"live"});' }));
    await page.route('**/*.tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII=', 'base64') }));
    if (scenario.name === 'mobile') await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: async data => { window.__sharedListing = data; } });
    });
    if (scenario.geo) await page.addInitScript(kind => {
      if (kind === 'insecure') Object.defineProperty(window, 'isSecureContext', { value: false });
      else if (kind === 'unsupported') Object.defineProperty(navigator, 'geolocation', { value: undefined });
      else Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: (_ok, error) => { if (kind !== 'dismissed') setTimeout(() => error({ code: kind === 'geo-timeout' ? 3 : 2 }), 10); } } });
    }, scenario.geo);
    const errors = []; const calls = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    await page.route('**/rest/v1/rpc/**', async route => {
      const name = route.request().url().split('/').pop(); calls.push(name);
      if (name === 'mealshare_pilot_capabilities_v1') return route.fulfill({ json: { role_switch: true } });
      if (name === 'mealshare_discovery_preferences') return route.fulfill({ json: { vegetarian: false, nut_free: false, radius_km: 15, alerts: false, latitude: null, longitude: null } });
      if (name === 'mealshare_discovery_v2') {
        if (scenario.timeout) return route.abort('timedout');
        if (scenario.delay) await new Promise(resolve => setTimeout(resolve, scenario.delay));
        if (scenario.status) return route.fulfill({ status: scenario.status, contentType: 'application/json', body: JSON.stringify({ message: 'QA error' }) });
        if (scenario.malformed) return route.fulfill({ status: 200, contentType: 'application/json', body: '{' });
        return route.fulfill({ status: 200, json: scenario.rows });
      }
      if (name === 'mealshare_switch_public_role') return route.fulfill({ status: 200, json: route.request().postDataJSON().requested_role });
      if (name === 'mealshare_claim_for_pickup') { await new Promise(resolve => setTimeout(resolve, 300)); return route.fulfill({ status: 200, json: null }); }
      return route.fulfill({ status: 200, json: name === 'mealshare_account_details' ? { full_name: 'Test user' } : [] });
    });
    await page.goto(`${process.env.MEALSHARE_TEST_URL || 'http://localhost:3000'}/tests/browser/harness.html`);
    if (scenario.delay) { await page.getByText('Loading listings…').waitFor(); await page.screenshot({ path: path.join(output, 'slow-loading.png'), fullPage: true }); }
    if (scenario.status || scenario.malformed || scenario.timeout) await page.getByText('Could not load available food. Please try again.').waitFor();
    else if (!scenario.rows.length) await page.getByText('No food is available right now. New listings will appear automatically.').waitFor();
    else await page.getByRole('heading', { name: 'QA bread' }).waitFor();
    assert.equal(await page.getByText(/Data saver/i).count(), 0);
    if (scenario.name === 'mobile' || scenario.name === 'desktop') {
      await page.getByRole('button', { name: 'Use my current location' }).click();
      await page.getByText('Using your selected location').waitFor();
      assert.equal(await page.getByRole('heading', { name: 'QA bread' }).count(), 1);
      if (scenario.name === 'mobile') assert.equal(await page.getByLabel('Navigate to').isVisible(), true);
    }
    if (scenario.denied) {
      await page.getByRole('button', { name: 'Use my current location' }).click();
      await page.getByText(/Location permission was denied/).waitFor();
      assert.equal(await page.getByRole('heading', { name: 'QA bread' }).count(), 1);
      await page.getByRole('button', { name: 'Choose on map' }).click();
      const map = page.getByRole('region', { name: 'Choose your location on the map' });
      await map.waitFor();
      await map.locator('.leaflet-tile-loaded').first().waitFor({ timeout: 15000 });
      await page.screenshot({ path: path.join(output, 'choose-location-map.png'), fullPage: true });
      await map.click({ position: { x: 80, y: 150 } });
      await page.getByText('Using your selected location').waitFor();
      assert.equal(await page.getByText(/Location permission was denied/).count(), 0);
      await page.reload();
      await page.getByText('Using your selected location').waitFor();
      await page.screenshot({ path: path.join(output, 'chosen-location.png'), fullPage: true });
    }
    if (scenario.geo) {
      await page.getByRole('button', { name: 'Use my current location' }).click();
      if (scenario.geo === 'dismissed') { await page.getByRole('button', { name: 'Finding location…' }).waitFor(); await page.screenshot({ path: path.join(output, 'location-waiting.png'), fullPage: true }); }
      const expected = scenario.geo === 'insecure' ? /Location requires HTTPS/ : scenario.geo === 'unsupported' ? /Location is not available/ : scenario.geo === 'unavailable' ? /Your location is unavailable/ : /Finding your location timed out/;
      await page.getByText(expected).waitFor({ timeout: 25000 });
      await page.screenshot({ path: path.join(output, `${scenario.name}-error.png`), fullPage: true });
      await page.getByRole('button', { name: 'Enter coordinates' }).click();
      await page.getByLabel('Latitude').fill('12.97');
      await page.getByLabel('Longitude').fill('77.59');
      await page.getByRole('button', { name: 'Use coordinates' }).click();
      await page.getByText('Using your selected location').waitFor();
      await page.reload();
      await page.getByText('Using your selected location').waitFor();
      await page.getByRole('button', { name: 'Clear location' }).click();
      await page.reload();
      await page.getByText('Browse all available food').waitFor();
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, `${scenario.name}: horizontal overflow`);
    await page.screenshot({ path: path.join(output, `${scenario.name}.png`), fullPage: true });
    console.log(JSON.stringify({ scenario: scenario.name, pass: true, calls, errors }));
    if (scenario.name === 'mobile') {
      await page.getByRole('button', { name: 'Share QA bread' }).click();
      const shared = await page.evaluate(() => window.__sharedListing);
      assert.match(shared.text, /QA bread/);
      assert.doesNotMatch(shared.text, /12\.98|77\.59/);
      await page.getByRole('searchbox', { name: 'Search food' }).fill('<script> & '.repeat(100));
      await page.getByText('No food matches your filters right now.').waitFor();
      await page.screenshot({ path: path.join(output, 'long-search.png'), fullPage: true });
      await page.getByRole('button', { name: 'Clear filters' }).click();
      await page.getByRole('heading', { name: 'QA bread' }).waitFor();
      await page.getByRole('button', { name: 'Request food' }).dblclick();
      await page.getByText('Your request has been sent to the donor.').waitFor();
      assert.equal(calls.filter(name => name === 'mealshare_claim_for_pickup').length, 1);
      await page.screenshot({ path: path.join(output, 'request.png'), fullPage: true });
      await page.getByRole('button', { name: 'Show map' }).click();
      await page.getByRole('region', { name: 'Map of available food listings' }).waitFor();
      await page.locator('.leaflet-tile-loaded').first().waitFor({ timeout: 15000 });
      await page.screenshot({ path: path.join(output, 'map.png'), fullPage: true });
      await page.getByLabel('Navigate to').selectOption('account');
      await page.reload();
      await page.getByRole('heading', { name: 'Your account' }).waitFor();
      await page.goBack();
      await page.getByRole('heading', { name: 'Available Surplus Nearby' }).waitFor();
      await page.goForward();
      await page.getByRole('heading', { name: 'Your account' }).waitFor();
      await page.getByRole('button', { name: 'Switch to donor' }).click();
      await page.getByText('You are now using donor mode.').waitFor();
      assert.equal(await page.getByLabel('Navigate to').locator('option[value="donations"]').count(), 1);
      await page.screenshot({ path: path.join(output, 'role-switch.png'), fullPage: true });
      console.log(JSON.stringify({ scenario: 'role-switch', pass: true, calls, errors }));
    }
    await context.close();
  }
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });



