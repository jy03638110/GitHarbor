// Smoke test of the PORTABLE exe: unpacks itself to a temp dir, starts the app.
// We launch it in a copied folder, point remote debugging at it via env, and
// confirm the UI comes up and portable data folder logic works.
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const PORTABLE_DIR = path.join(ROOT, '.tmp-e2e', 'portable-test');
const EXE = path.join(PORTABLE_DIR, 'GitHarbor-1.0.0-Portable.exe');
const PORT = Number(process.env.GH_PORTABLE_PORT || 9352);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const http = require('http');

function getJson(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
    });
    req.on('error', reject);
    req.setTimeout(3000, () => { req.destroy(new Error('timeout')); });
  });
}

(async () => {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS; delete env.NODE_EXTRA_CA_CERTS;
  // NOTE: portable stub sets PORTABLE_EXECUTABLE_DIR itself; we only pass the debugging port.
  env.GITHARBOR_E2E_PORT = String(PORT);
  // Remove any prior portable data folder so the test is deterministic.
  fs.rmSync(path.join(PORTABLE_DIR, 'GitHarbor-Data'), { recursive: true, force: true });

  const child = spawn(EXE, [], { cwd: PORTABLE_DIR, env, stdio: 'pipe' });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  let ok = false;
  try {
    let target = null;
    for (let i = 0; i < 200 && !target; i += 1) {
      try {
        const list = await getJson(`http://127.0.0.1:${PORT}/json/list`);
        target = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
      } catch { /* unpacking/starting */ }
      if (!target) await sleep(300);
    }
    console.log(target ? 'PASS  portable exe started and exposed renderer page' : 'FAIL  portable exe did not expose renderer page within 60s');
    if (!target) { console.log('stderr:', stderr.slice(-600)); process.exitCode = 1; return; }
    console.log('url:', target.url.replace(/\\/g, '/').slice(0, 110));
    // Wait a little and check that the portable data dir gets created next to the exe.
    await sleep(2500);
    const dataDir = path.join(PORTABLE_DIR, 'GitHarbor-Data');
    const exists = fs.existsSync(dataDir);
    console.log(exists ? 'PASS  portable data folder created next to exe' : 'FAIL  portable data folder missing');
    if (exists) console.log('   entries:', fs.readdirSync(dataDir).slice(0, 8).join(', '));
    // Give the app a few more seconds to render, then confirm via the CDP JSON the page title.
    await sleep(1500);
    const list = await getJson(`http://127.0.0.1:${PORT}/json/list`);
    const page = list.find((t) => t.type === 'page');
    console.log('title:', page ? page.title : '(none)');
    ok = page && /GitHarbor/i.test(page.title);
    console.log(ok ? 'PASS  portable exe window title is GitHarbor' : 'FAIL  unexpected title');
  } catch (e) {
    console.log('FAIL  portable test error:', e.message.slice(0, 200));
  } finally {
    try { child.kill(); } catch { /* ignore */ }
    // Kill any leftover unpacked app processes started from the portable temp dir
    try {
      require('child_process').execSync('taskkill /F /IM GitHarbor.exe', { stdio: 'ignore' });
    } catch { /* none */ }
    await sleep(800);
    process.exit(process.exitCode || 0);
  }
})();
