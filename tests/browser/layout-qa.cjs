// Requires a running Vite server. Screenshots are written to artifacts/browser-qa/layout.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.MEALSHARE_BROWSER_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
  const output = path.join(process.cwd(), 'artifacts', 'browser-qa', 'layout');
  fs.mkdirSync(output, { recursive: true });
  const pages = [
    ['RECEIVER', 'discover', 'Available Surplus Nearby'], ['RECEIVER', 'map', 'Surplus Food Map'],
    ['RECEIVER', 'requests', 'My Surplus Food Requests'], ['RECEIVER', 'messages', 'Messages'],
    ['RECEIVER', 'pickups', 'Live Tracking'], ['RECEIVER', 'notifications', 'Notifications'],
    ['RECEIVER', 'account', 'Your account'], ['DONOR', 'donations', 'My Donations'],
  ];
  for (const width of [320, 360, 390, 414, 768, 1024, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 850 } });
    const page = await context.newPage();
    await page.route('**/src/services/liveUpdates.ts*', route => route.fulfill({ contentType: 'application/javascript', body: 'export const useLiveUpdates=()=>({revision:0,connection:"live"});' }));
    await page.route('**/*.tile.openstreetmap.org/**', route => route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aX1cAAAAASUVORK5CYII=', 'base64') }));
    const errors = []; const calls = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.route('**/rest/v1/rpc/**', route => {
      const name = route.request().url().split('/').pop(); calls.push(name);
      if (name === 'mealshare_discovery_preferences') return route.fulfill({ json: { vegetarian: false, nut_free: false, radius_km: 15, alerts: false, latitude: null, longitude: null } });
      return route.fulfill({ status: 200, json: name === 'mealshare_account_details' ? { full_name: 'Test user' } : name === 'mealshare_categories' ? [{ id: '1', name: 'Bakery' }] : [] });
    });
    for (const [role, screen, heading] of pages) {
      const start = calls.length;
      await page.goto(`${process.env.MEALSHARE_TEST_URL || 'http://localhost:3000'}/tests/browser/harness.html?role=${role}#${screen}`);
      await page.getByRole('heading', { name: heading, exact: true }).first().waitFor();
      if (screen === 'map') await page.getByRole('region', { name: 'Map of available food listings' }).waitFor();
      if (screen === 'donations') await page.locator('select[name="category_id"]').waitFor();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflow, false, `${width} ${screen}: horizontal overflow`);
      await page.screenshot({ path: path.join(output, `${width}-${screen}.png`), fullPage: true });
      assert.deepEqual(errors, [], `${width} ${screen}: unexpected browser errors`);
      console.log(JSON.stringify({ width, screen, calls: calls.slice(start), errors: errors.splice(0) }));
    }
    await context.close();
  }
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });

