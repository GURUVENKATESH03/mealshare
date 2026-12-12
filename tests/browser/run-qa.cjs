const { spawn } = require('node:child_process');
const path = require('node:path');

(async () => {
  const url = process.env.MEALSHARE_TEST_URL || 'http://127.0.0.1:3013';
  const server = process.env.MEALSHARE_TEST_URL ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '3013', '--strictPort'], { stdio: 'inherit', windowsHide: true, env: { ...process.env, VITE_ROLE_SWITCH_ENABLED: 'true' } });
  try {
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) { try { if ((await fetch(url)).ok) { ready = true; break; } } catch {} await new Promise(resolve => setTimeout(resolve, 200)); }
    if (!ready) throw new Error('QA server did not start');
    for (const script of process.argv.slice(2).length ? process.argv.slice(2) : ['manual-qa.cjs']) {
      if (!['manual-qa.cjs', 'layout-qa.cjs', 'login-qa.cjs'].includes(script)) throw new Error('Unknown QA script');
      const child = spawn(process.execPath, [path.join(__dirname, script)], { stdio: 'inherit', windowsHide: true, env: { ...process.env, MEALSHARE_TEST_URL: url } });
      const code = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', resolve); });
      if (code !== 0) throw new Error(`${script} failed with ${code}`);
    }
  } finally { server?.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
