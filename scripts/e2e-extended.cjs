// Extended E2E: download flow, route failure fallback, deep links, custom route,
// bookmarks and navigation - driven against the real built app over CDP.
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.GITHARBOR_DEBUG_PORT || 9336);
const PROFILE = path.join(ROOT, '.tmp-e2e', 'profile-ext');
const DL_DIR = path.join(ROOT, '.tmp-e2e', 'downloads');
const SHOTS = path.join(ROOT, 'docs', 'shots');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.rmSync(DL_DIR, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  fs.mkdirSync(DL_DIR, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });

  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS;
  env.GITHARBOR_DEBUG_PORT = String(PORT);
  env.GITHARBOR_TEST_USERDATA = PROFILE;
  env.GITHARBOR_E2E_PORT = String(PORT);
  env.GITHARBOR_DOWNLOADS_DIR = DL_DIR;

  const child = spawn(ELECTRON, [path.join(ROOT, 'scripts', 'e2e-harness.cjs')], { cwd: ROOT, env, stdio: 'pipe' });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  let browser;
  const pageErrors = [];
  const consoleErrors = [];
  const results = [];
  const check = (name, cond, detail = '') => {
    results.push({ name, ok: Boolean(cond), detail });
    console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  };

  try {
    let target;
    for (let i = 0; i < 120 && !target; i += 1) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        target = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
      } catch { /* wait */ }
      if (!target) await sleep(250);
    }
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    const page = browser.contexts()[0].pages()[0];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    await page.setViewportSize({ width: 1380, height: 880 }).catch(() => {});
    await page.waitForSelector('.window', { timeout: 20000 });
    await page.waitForSelector('.repo-card, .error-state', { timeout: 25000 });
    await sleep(400);
    const shot = async (name) => { try { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } catch { /* ignore */ } };

    // ---- Deep link: releases tag
    await page.locator('.address-input').click();
    await page.locator('.address-input').fill('https://github.com/electron/electron/releases');
    await page.locator('.address-input').press('Enter');
    await page.waitForSelector('.release-item', { timeout: 25000 });
    await sleep(500);
    const relTabActive = await page.locator('.repo-tab.active').innerText();
    check('release deep link opens Releases tab', /版本发布/.test(relTabActive), relTabActive.replace(/\s+/g, ' '));

    // ---- Download the smallest asset end-to-end
    const smallest = await page.evaluate(async () => {
      const r = await window.gh.net.request({ requestId: 'find-small', kind: 'api', target: { path: '/repos/electron/electron/releases?per_page=1' }, options: {} });
      const bin = atob(r.dataBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const json = JSON.parse(new TextDecoder().decode(bytes));
      const rel = json[0];
      const a = [...rel.assets].sort((x, y) => x.size - y.size)[0];
      return { tag: rel.tag_name, name: a.name, size: a.size };
    });
    const filterInput = page.locator('.assets-box input[aria-label="筛选资源文件名"]');
    await filterInput.fill(smallest.name);
    await sleep(400);
    const targetRow = page.locator('.asset-row', { hasText: smallest.name }).first();
    await targetRow.waitFor({ timeout: 10000 });
    await targetRow.locator('button.btn.sm', { hasText: /下载|重试/ }).first().click();
    await page.waitForFunction((fname) => {
      const rows = Array.from(document.querySelectorAll('.asset-row'));
      const row = rows.find((r) => r.innerText.includes(fname));
      return row && (row.innerText.includes('已下载') || document.querySelector('.banner.error'));
    }, smallest.name, { timeout: 40000 }).catch(() => {});
    await sleep(500);
    const rowsText = await page.locator('.asset-row', { hasText: smallest.name }).first().innerText();
    const downloadedFile = path.join(DL_DIR, smallest.name);
    const exists = fs.existsSync(downloadedFile);
    check('release asset downloads via app', rowsText.includes('已下载') && exists, `row="${rowsText.replace(/\s+/g, ' ').slice(0, 60)}" file=${exists} size=${exists ? fs.statSync(downloadedFile).size : 0}`);
    if (exists) {
      const head = fs.readFileSync(downloadedFile).subarray(0, 40).toString('utf8').replace(/\s+/g, ' ');
      check('downloaded file has plausible content', fs.statSync(downloadedFile).size === smallest.size, `expected=${smallest.size} got=${fs.statSync(downloadedFile).size} head="${head.slice(0, 30)}"`);
    }
    // No stray .part files remain
    const parts = fs.readdirSync(DL_DIR).filter((f) => f.endsWith('.part'));
    check('no partial files left behind', parts.length === 0, parts.join(','));
    await shot('11-release-downloaded');

    // ---- Bookmarks: bookmark from repo header then open 我的收藏
    await page.locator('.address-input').click();
    await page.locator('.address-input').fill('https://github.com/electron/electron');
    await page.locator('.address-input').press('Enter');
    await page.waitForSelector('.repo-header', { timeout: 25000 });
    await sleep(600);
    const markBtn = page.locator('.repo-actions button', { hasText: '收藏' }).first();
    await markBtn.click();
    await sleep(500);
    await page.locator('.nav-item', { hasText: '我的收藏' }).click();
    await page.waitForSelector('.modal', { timeout: 5000 });
    const modalText = await page.locator('.modal').innerText();
    check('bookmark saved and listed', modalText.includes('electron') && modalText.includes('收藏于'), modalText.replace(/\s+/g, ' ').slice(0, 80));
    await page.locator('.modal .btn', { hasText: '关闭' }).click();
    await sleep(300);

    // ---- Settings: add custom route + validation
    await page.locator('.nav-item', { hasText: '线路与设置' }).click();
    await page.waitForSelector('.set-card', { timeout: 10000 });
    await sleep(500);
    await page.getByRole('button', { name: /添加自定义线路/ }).click();
    const customForm = page.locator('.custom-form');
    await customForm.waitFor({ timeout: 5000 });
    await customForm.locator('input[placeholder*="ghproxy.example.com"]').fill('http://bad-address');
    await customForm.getByRole('button', { name: '添加线路' }).click();
    await sleep(300);
    const formErr = await customForm.locator('.banner.error').innerText().catch(() => '');
    check('invalid custom mirror rejected', /https:\/\//.test(formErr), formErr.slice(0, 50));
    await customForm.locator('input[placeholder*="例如 我的镜像"]').fill('测试镜像');
    await customForm.locator('input[placeholder*="ghproxy.example.com"]').fill('https://mirror.example.com/');
    await customForm.getByRole('button', { name: '添加线路' }).click();
    await sleep(500);
    const routeNames = await page.locator('.route-title').allInnerTexts();
    check('custom mirror added to route list', routeNames.some((t) => t.includes('测试镜像')), routeNames.map((t) => t.replace(/\s+/g, ' ')).join(' | ').slice(0, 120));
    // Remove it again
    const customRow = page.locator('.route-row', { hasText: '测试镜像' });
    await customRow.locator('button[aria-label="移除自定义线路"]').click();
    await sleep(400);
    const namesAfter = await page.locator('.route-title').allInnerTexts();
    check('custom mirror removed', !namesAfter.some((t) => t.includes('测试镜像')), `remaining=${namesAfter.length}`);

    // ---- Disable all routes -> clear warning, then restore
    const switches = page.locator('.route-row .switch.on');
    const switchCount = await switches.count();
    for (let i = 0; i < switchCount; i += 1) await page.locator('.route-row .switch.on').first().click();
    await sleep(500);
    const emptyWarn = await page.locator('.banner.warn').first().innerText().catch(() => '');
    check('all-routes-disabled warning is shown', /没有启用任何访问线路|还没有启用的访问线路/.test(emptyWarn), emptyWarn.replace(/\s+/g, ' ').slice(0, 70));
    await shot('12-settings-no-routes');
    for (let i = 0; i < 4; i += 1) {
      const offSwitch = page.locator('.route-row .switch').nth(i);
      if (!(await offSwitch.getAttribute('class')).includes('on')) await offSwitch.click();
    }
    await sleep(400);
    // go home and confirm the app recovers
    await page.locator('.sidebar-nav .nav-item').first().click();
    await page.waitForSelector('.repo-card, .error-state', { timeout: 25000 });
    await sleep(500);
    const cardsAfterRestore = await page.locator('.repo-card').count();
    check('app recovers after re-enabling routes', cardsAfterRestore >= 4, `cards=${cardsAfterRestore}`);

    // ---- Back / forward navigation
    await page.locator('.hero-search input').fill('electron/electron');
    await page.locator('.hero-search input').press('Enter');
    await page.waitForSelector('.repo-header', { timeout: 25000 });
    await sleep(400);
    await page.locator('button[aria-label="后退"]').click();
    await sleep(500);
    const backHome = await page.locator('.home-hero').count();
    check('back button returns home', backHome === 1, '');
    await page.locator('button[aria-label="前进"]').click();
    await page.waitForSelector('.repo-header', { timeout: 15000 });
    const fwdTitle = await page.locator('.repo-title').innerText();
    check('forward button restores repo view', /electron/i.test(fwdTitle), fwdTitle.replace(/\s+/g, ' '));
    await shot('13-repo-avatar');

    check('no page errors during extended flow', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
    check('no console errors during extended flow', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));

    const failed = results.filter((r) => !r.ok);
    console.log(`\n==== ${results.length - failed.length}/${results.length} extended checks passed ====`);
    if (failed.length) console.log('FAILED:\n' + failed.map((f) => `${f.name} :: ${f.detail}`).join('\n'));
    process.exitCode = failed.length ? 1 : 0;
  } catch (err) {
    console.error('Extended E2E error:', err);
    try {
      const pages = browser?.contexts()[0]?.pages() || [];
      if (pages[0]) {
        await pages[0].screenshot({ path: path.join(SHOTS, 'zz-ext-failure.png') });
        console.log('DOM:', (await pages[0].locator('body').innerText()).slice(0, 700).replace(/\n+/g, ' | '));
        console.log('CONSOLE:', consoleErrors.slice(-4).join('\n'));
        console.log('PAGE ERR:', pageErrors.slice(-4).join('\n'));
      }
    } catch { /* ignore */ }
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    if (stderr && /uncaught|Unhandled/i.test(stderr)) console.log('main stderr:', stderr.split('\n').filter((l) => /uncaught|Unhandled/i.test(l)).slice(0, 6).join('\n'));
    await sleep(600);
    process.exit(process.exitCode || 0);
  }
}
main();
