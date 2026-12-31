// End-to-end UI test driver for GitHarbor (development use only).
// Launches the real Electron app via the harness, connects with Playwright over
// CDP, drives the main user journeys, saves screenshots and reports failures.
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.GITHARBOR_DEBUG_PORT || 9333);
const PROFILE = process.env.GITHARBOR_TEST_USERDATA || path.join(ROOT, '.tmp-e2e', 'profile');
const SHOTS = path.join(ROOT, 'docs', 'shots');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const MODE = process.argv[2] || 'full';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForTarget(timeoutMs = 30000) {
  const started = Date.now();
  let lastErr;
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
      if (page && page.webSocketDebuggerUrl) return page;
    } catch (e) { lastErr = e; }
    await sleep(250);
  }
  throw new Error('Electron target not found: ' + (lastErr && lastErr.message));
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  // Clean profile for deterministic runs
  for (const f of ['settings.json', 'downloads.json', 'api-cache.json']) {
    try { fs.rmSync(path.join(PROFILE, f), { force: true }); } catch { /* ignore */ }
  }
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.NODE_OPTIONS;
  delete env.ELECTRON_NO_ATTACH_CONSOLE;
  env.GITHARBOR_DEBUG_PORT = String(PORT);
  env.GITHARBOR_TEST_USERDATA = PROFILE;
  env.GITHARBOR_E2E_PORT = String(PORT);
  env.GITHARBOR_DEV = '0';

  const child = spawn(ELECTRON, [path.join(ROOT, 'scripts', 'e2e-harness.cjs')], { cwd: ROOT, env, stdio: 'pipe' });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  child.stdout.on('data', (d) => { /* swallow */ });

  let browser;
  const consoleErrors = [];
  const pageErrors = [];
  const results = [];
  const check = (name, cond, detail = '') => {
    results.push({ name, ok: Boolean(cond), detail });
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  };

  try {
    const target = await waitForTarget();
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    const ctx = browser.contexts()[0];
    const page = ctx.pages()[0] || await ctx.waitForEvent('page');
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => { pageErrors.push(String(e)); });
    await page.setViewportSize({ width: 1380, height: 880 }).catch(() => {});
    await page.waitForSelector('.window', { timeout: 20000 });
    await page.waitForSelector('.home-hero, .repo-header', { timeout: 20000 });
    await sleep(500);
    const shot = async (name) => {
      try { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } catch (e) { console.log('screenshot fail', name, e.message.slice(0, 80)); }
    };

    if (MODE === 'smoke') {
      await shot('00-smoke-home');
      const title = await page.title();
      check('window loads index.html', /GitHarbor/i.test(title), title);
      await browser.close();
      child.kill();
      return;
    }

    // ---------------- 1. Home
    await page.waitForSelector('.repo-card, .featured-card', { timeout: 20000 }).catch(() => {});
    await sleep(900);
    const heroText = await page.locator('.home-hero').innerText().catch(() => '');
    check('home hero renders', heroText.includes('GitHub'), heroText.slice(0, 30));
    const homeCards = await page.locator('.repo-card').count();
    check('home feed shows repo cards', homeCards >= 4, `cards=${homeCards}`);
    const hasErrorOnHome = await page.locator('.error-state').count();
    check('home has no error state', hasErrorOnHome === 0, `errors=${hasErrorOnHome}`);
    await shot('01-home');

    // ---------------- 2. Search from hero
    await page.locator('.hero-search input').fill('electron/electron');
    await page.locator('.hero-search input').press('Enter');
    await page.waitForSelector('.repo-header', { timeout: 25000 });
    await sleep(1200);
    const repoTitle = await page.locator('.repo-title').innerText();
    check('smart input navigates to repo', /electron/i.test(repoTitle), repoTitle.replace(/\s+/g, ' '));
    await shot('02-repo-overview');

    // ---------------- 3. README renders
    await page.waitForSelector('.readme-body .markdown-body', { timeout: 20000 }).catch(() => {});
    const readmeHtmlLen = await page.locator('.readme-body .markdown-body').innerHTML().then((h) => h.length).catch(() => 0);
    check('README markdown renders', readmeHtmlLen > 500, `len=${readmeHtmlLen}`);

    // ---------------- 4. Files tab
    await page.getByRole('tab', { name: /文件/ }).click();
    await page.waitForSelector('.tree-row', { timeout: 20000 });
    await sleep(600);
    const treeRows = await page.locator('.tree-row').count();
    check('file tree loads', treeRows >= 5, `rows=${treeRows}`);
    await page.locator('.tree-search input').fill('package.json');
    await sleep(250);
    await page.locator('.tree-row').first().click();
    await page.waitForSelector('.code-box, .markdown-body', { timeout: 20000 });
    await sleep(500);
    const previewText = await page.locator('.preview-body').innerText();
    check('file preview renders code', previewText.includes('"name"') || previewText.includes('electron'), previewText.slice(0, 60).replace(/\n/g, ' '));
    await shot('03-files');

    // ---------------- 5. Issues tab + detail
    await page.getByRole('tab', { name: /问题/ }).click();
    // Give the tab a moment to mount and finish its first load before asserting.
    await page.waitForSelector('.issues-toolbar', { timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll('.issue-row').length > 0 || !!document.querySelector('.error-state') || !!document.querySelector('.empty-state'), null, { timeout: 25000 }).catch(() => {});
    await sleep(300);
    await page.locator('#content').evaluate((el) => { el.scrollTop = 0; });
    const issueCount = await page.locator('.issue-row').count();
    check('issues list loads', issueCount >= 5, `issues=${issueCount}`);
    await shot('04-issues');
    await page.locator('.issue-row').first().click();
    await page.waitForSelector('.issue-detail-title', { timeout: 20000 });
    await sleep(700);
    const detailScroll = await page.locator('#content').evaluate((el) => el.scrollTop);
    check('issue detail scrolls to top', detailScroll < 20, `scrollTop=${detailScroll}`);
    const detailBody = await page.locator('.thread').innerText();
    check('issue detail opens with body', detailBody.length > 30, `len=${detailBody.length}`);
    await shot('05-issue-detail');
    await page.getByRole('button', { name: /返回列表/ }).click();
    await sleep(300);

    // ---------------- 6. Releases tab
    await page.getByRole('tab', { name: /版本发布/ }).click();
    await page.waitForSelector('.release-item', { timeout: 20000 });
    await sleep(700);
    const relCount = await page.locator('.release-item').count();
    check('releases list loads', relCount >= 1, `releases=${relCount}`);
    const assetRows = await page.locator('.asset-row').count();
    check('assets render', assetRows >= 1, `assets=${assetRows}`);
    await shot('06-releases');

    // ---------------- 7. Settings
    await page.locator('.nav-item', { hasText: '线路与设置' }).click();
    await page.waitForSelector('.set-card', { timeout: 10000 });
    await sleep(600);
    const setText = await page.locator('.page').innerText();
    check('settings page renders', setText.includes('访问线路') && setText.includes('GitHub Token'), '');
    await shot('07-settings');
    const benchBtn = page.getByRole('button', { name: /一键测速/ });
    if (await benchBtn.count()) {
      await benchBtn.click();
      await page.waitForFunction(() => !document.body.innerText.includes('正在测速'), null, { timeout: 15000 }).catch(() => {});
      await sleep(400);
      await shot('08-settings-bench');
      const latTexts = await page.locator('.route-lat').allInnerTexts();
      check('benchmark reports latencies', latTexts.some((t) => /ms/.test(t)), latTexts.join(' | '));
    }

    // ---------------- 8. Error state via search of nonexistent repo
    await page.locator('.address-input').click();
    await page.locator('.address-input').fill('https://github.com/this-org-does-not-exist-gh-test/nope-repo');
    await page.locator('.address-input').press('Enter');
    await page.waitForSelector('.error-state', { timeout: 25000 });
    await sleep(500);
    const errText = await page.locator('.error-state').innerText();
    check('404 shows friendly error', errText.includes('没有找到对应内容') || errText.includes('NOT_FOUND'), errText.slice(0, 70).replace(/\n/g, ' '));
    await shot('09-error-404');

    // ---------------- 9. Search page
    await page.locator('.address-input').click();
    await page.locator('.address-input').fill('rust web framework');
    await page.locator('.address-input').press('Enter');
    await page.waitForSelector('.repo-grid .repo-card, .empty-state', { timeout: 25000 });
    await sleep(700);
    const searchCards = await page.locator('.repo-grid .repo-card').count();
    check('keyword search returns repos', searchCards >= 3, `cards=${searchCards}`);
    await shot('10-search');

    // ---------------- 10. Console cleanliness
    check('no renderer page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
    check('no console errors', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));

    const failed = results.filter((r) => !r.ok);
    console.log(`\n==== ${results.length - failed.length}/${results.length} checks passed ====`);
    if (failed.length) console.log('FAILED:', failed.map((f) => f.name + ' :: ' + f.detail).join('\n'));
  } catch (err) {
    console.error('E2E driver error:', err);
    try {
      if (browser) {
        const pages = browser.contexts()[0]?.pages() || [];
        if (pages[0]) {
          await pages[0].screenshot({ path: path.join(SHOTS, 'zz-failure.png') });
          console.log('FAILURE DOM snippet:', (await pages[0].locator('body').innerText()).slice(0, 1200));
          console.log('CONSOLE:', consoleErrors.slice(-6).join('\n'));
          console.log('PAGE ERRORS:', pageErrors.slice(-6).join('\n'));
        }
      }
    } catch { /* ignore */ }
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    if (stderr && /uncaught|Unhandled|Error:/i.test(stderr)) {
      console.log('--- main stderr (filtered) ---\n' + stderr.split('\n').filter((l) => /uncaught|Unhandled|Error/i.test(l)).slice(0, 12).join('\n'));
    }
    await sleep(600);
    process.exit(process.exitCode || 0);
  }
}

main();
