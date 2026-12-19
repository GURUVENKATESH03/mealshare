const assert = require('node:assert/strict');
const { chromium } = require('playwright');

async function verify() {
  const browser = await chromium.launch({
    executablePath: process.env.MEALSHARE_BROWSER_PATH || undefined,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
    const backendRequests = [];
    page.on('request', request => {
      if (/\/rest\/v1\/|\/auth\/v1\//.test(request.url())) backendRequests.push(request.url());
    });
    await page.goto(new URL('/?practice=pickup', process.env.MEALSHARE_TEST_URL || 'http://localhost:3000').href);
    for (const name of ['Request both loaves', 'Approve the request', 'Mark arrival']) {
      await page.getByRole('button', { name }).click();
    }
    await page.getByLabel('Six-digit practice code').fill('000000');
    await page.getByRole('button', { name: 'Verify collection' }).click();
    await page.getByRole('alert').waitFor();
    await page.getByLabel('Six-digit practice code').fill('246810');
    await page.getByRole('button', { name: 'Verify collection' }).click();
    await page.getByRole('heading', { name: 'Collection complete' }).waitFor();
    await page.getByRole('button', { name: 'Practice again' }).click();
    await page.getByRole('heading', { name: 'Request the whole offer' }).waitFor();
    assert.deepEqual(backendRequests, []);
    console.log('Practice handover verified on mobile with zero account or database requests.');
  } finally { await browser.close(); }
}
verify().catch(error => { console.error(error); process.exitCode = 1; });
