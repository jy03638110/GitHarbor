// Smoke test of the PACKAGED application (release-build/win-unpacked/GitHarbor.exe).
// Launches the real packaged exe with an isolated profile, connects over CDP and
// verifies the packaged renderer + main process work end-to-end.
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const EXE = process.env.GH_PKG_EXE
  ? path.resolve(ROOT, process.env.GH_PKG_EXE)
  : path.join(ROOT, 'release-build', 'win-unpacked', 'GitHarbor.exe');
const PORT = Number(process.env.GH_PKG_PORT || 9350);
const PROFILE = path.join(ROOT, '.tmp-e2e', 'profile-packaged');
const SHOTS = path.join(ROOT, 'docs', 'shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS; delete env.NODE_EXTRA_CA_CERTS;
  env.GITHARBOR_E2E_PORT = String(PORT);
  env.GITHARBOR_TEST_USERDATA = PROFILE;

  const child = spawn(EXE, [], { cwd: path.dirname(EXE), env, stdio: 'pipe' });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  let browser;
  const results = [];
  const ok = (name, cond, detail = '') => { results.push({ name, ok: Boolean(cond), detail }); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };
  const pageErrors = [];
  const consoleErrors = [];
  try {
    let target;
    for (let i = 0; i < 160 && !target; i += 1) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        target = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
      } catch { /* wait */ }
      if (!target) await sleep(300);
    }
    ok('packaged exe exposes a renderer page', Boolean(target), target ? target.url.slice(0, 70) : 'no target');
    if (!target) throw new Error('no page from packaged exe');
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    const page = browser.contexts()[0].pages()[0];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    await page.setViewportSize({ width: 1380, height: 880 }).catch(() => {});
    await page.waitForSelector('.window', { timeout: 20000 });
    await page.waitForSelector('.home-hero, .repo-card, .error-state', { timeout: 30000 });
    await sleep(1200);
    ok('packaged app loads file:// renderer', target.url.startsWith('file://'), target.url.replace(/\\/g, '/').split('/').slice(-2).join('/'));
    const info = await page.evaluate(() => window.gh.app.info());
    ok('main process bridge works (app.info)', Boolean(info && info.ok && info.version), `version=${info && info.version} electron=${info && info.electron} portable=${info && info.isPortable}`);
    const hero = await page.locator('.home-hero').innerText().catch(() => '');
    ok('home hero renders in packaged app', hero.includes('GitHub'), hero.split('\n')[1] || '');
    // The trending feed renders below the fold; give it time to finish its first request.
    await page.waitForFunction(() => document.querySelectorAll('.repo-card').length > 0 || !!document.querySelector('.error-state'), null, { timeout: 20000 }).catch(() => {});
    await sleep(400);
    const cards = await page.locator('.repo-card').count();
    ok('home feed loads data through packaged network stack', cards >= 4, `cards=${cards}`);
    const hasErr = await page.locator('.error-state').count();
    ok('no error state on packaged home', hasErr === 0, `errors=${hasErr}`);
    // one repo navigation inside packaged app
    await page.locator('.hero-search input').fill('electron/electron');
    await page.locator('.hero-search input').press('Enter');
    await page.waitForSelector('.repo-header', { timeout: 30000 });
    await sleep(700);
    const repoTitle = await page.locator('.repo-title').innerText();
    ok('repo opens in packaged app', /electron/i.test(repoTitle), repoTitle.replace(/\s+/g, ' ').slice(0, 40));
    await page.screenshot({ path: path.join(SHOTS, 'packaged-repo.png') });
    await page.locator('.sidebar-nav .nav-item').first().click();
    await page.waitForSelector('.home-hero', { timeout: 15000 });
    await sleep(500);
    await page.screenshot({ path: path.join(SHOTS, 'packaged-home.png') });
    ok('no page errors in packaged app', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
    ok('no console errors in packaged app', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));
    const failed = results.filter((r) => !r.ok);
    console.log(`\n==== ${results.length - failed.length}/${results.length} packaged checks passed ====`);
    process.exitCode = failed.length ? 1 : 0;
  } catch (e) {
    console.error('packaged smoke error:', e.message.slice(0, 300));
    console.log('stderr tail:', stderr.split('\n').slice(-8).join('\n'));
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    await sleep(700);
    process.exit(process.exitCode || 0);
  }
})();
