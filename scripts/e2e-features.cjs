// E2E for the four UX upgrades: sidebar collapse, fluid content width,
// download-history manager and mouse side-button navigation.
// Uses a seeded downloads.json / downloads dir so it works without network.
// Usage: node scripts/e2e-features.cjs
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.GH_FEATURE_PORT || 9346);
const PROFILE = path.join(ROOT, '.tmp-e2e', 'profile-features');
const DL_DIR = path.join(ROOT, '.tmp-e2e', 'downloads-features');
const SHOTS = path.join(ROOT, 'docs', 'shots');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SEED_FILES = {
  'demo-keep-a.bin': 'KEEP-A',
  'demo-delete-b.bin': 'DELETE-B',
  'demo-clear-c.bin': 'CLEAR-C',
  'demo-keep-d.bin': 'KEEP-D',
};

const results = [];
const check = (name, cond, detail = '') => {
  results.push({ name, ok: Boolean(cond), detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
};

function seedProfile() {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.rmSync(DL_DIR, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  fs.mkdirSync(DL_DIR, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const [name, content] of Object.entries(SEED_FILES)) {
    fs.writeFileSync(path.join(DL_DIR, name), content);
  }
  const now = Date.now();
  const history = [
    { id: 'rec-a', file: 'demo-keep-a.bin', repo: 'demo/alpha', tag: 'v1.0.0', size: 6, path: path.join(DL_DIR, 'demo-keep-a.bin'), ts: now - 60000 },
    { id: 'rec-b', file: 'demo-delete-b.bin', repo: 'demo/beta', tag: 'v2.0.0', size: 8, path: path.join(DL_DIR, 'demo-delete-b.bin'), ts: now - 120000 },
    { id: 'rec-c', file: 'demo-clear-c.bin', repo: 'demo/gamma', tag: 'v3.0.0', size: 7, path: path.join(DL_DIR, 'demo-clear-c.bin'), ts: now - 180000 },
    { id: 'rec-d', file: 'gone-missing.bin', repo: 'demo/delta', tag: 'v4.0.0', size: 1234, path: path.join(DL_DIR, 'gone-missing.bin'), ts: now - 240000 },
    { id: 'rec-e', file: 'demo-keep-d.bin', repo: 'demo/epsilon', tag: 'v5.0.0', size: 7, path: path.join(DL_DIR, 'demo-keep-d.bin'), ts: now - 300000 },
  ];
  fs.writeFileSync(path.join(PROFILE, 'downloads.json'), JSON.stringify({ history }, null, 2));
}

async function openApp({ consoleErrors, pageErrors }) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS;
  env.GITHARBOR_DEBUG_PORT = String(PORT);
  env.GITHARBOR_TEST_USERDATA = PROFILE;
  env.GITHARBOR_E2E_PORT = String(PORT);
  env.GITHARBOR_DOWNLOADS_DIR = DL_DIR;
  const child = spawn(ELECTRON, [path.join(ROOT, 'scripts', 'e2e-harness.cjs')], { cwd: ROOT, env, stdio: 'pipe' });
  let browser;
  let target;
  for (let i = 0; i < 120 && !target; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
    } catch { /* wait */ }
    if (!target) await sleep(250);
  }
  if (!target) throw new Error('Electron target not found');
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const page = browser.contexts()[0].pages()[0];
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|net::ERR|Failed to load resource/i.test(m.text())) consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  await page.setViewportSize({ width: 1380, height: 880 }).catch(() => {});
  await page.waitForSelector('.window', { timeout: 20000 });
  await page.waitForSelector('.sidebar', { timeout: 10000 });
  await sleep(450);
  const shot = async (name) => { try { await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } catch { /* ignore */ } };
  const close = async () => {
    try { await browser.close(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    await sleep(650);
  };
  return { page, shot, close };
}

const sidebarWidth = (page) => page.evaluate(() => Math.round(document.querySelector('.sidebar').getBoundingClientRect().width));
const contentMetrics = (page) => page.evaluate(() => {
  const c = document.getElementById('content');
  const p = document.querySelector('.page');
  const cs = p ? getComputedStyle(p) : null;
  return {
    cw: c.clientWidth,
    pw: p ? Math.round(p.getBoundingClientRect().width) : null,
    maxW: cs ? cs.maxWidth : null,
    contentOverflow: c.scrollWidth > c.clientWidth + 1,
    docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
});

async function main() {
  const consoleErrors = [];
  const pageErrors = [];
  let currentApp = null;
  try {
    // ================================================================== Launch 1
    seedProfile();
    let app = await openApp({ consoleErrors, pageErrors });
    currentApp = app;
    let { page, shot } = app;

    // ---------------------------------------------------------- sidebar collapse
    const w0 = await sidebarWidth(page);
    check('sidebar is expanded by default', Math.abs(w0 - 228) <= 1, `w=${w0}`);
    const before = await contentMetrics(page);
    await page.locator('.sidebar-toggle').click();
    await sleep(420);
    const w1 = await sidebarWidth(page);
    const shellCls = await page.locator('.app-shell').getAttribute('class');
    check('sidebar collapses to an icon rail', Math.abs(w1 - 64) <= 1 && /sidebar-collapsed/.test(shellCls), `w=${w1} shell="${shellCls}"`);
    const after = await contentMetrics(page);
    check('content column widens after collapsing', after.cw - before.cw >= 150, `${before.cw} -> ${after.cw}`);
    const labelsHidden = await page.evaluate(() => Array.from(document.querySelectorAll('.sidebar .nav-label')).every((el) => getComputedStyle(el).display === 'none'));
    check('nav labels are hidden while collapsed', labelsHidden);
    const navTitles = await page.evaluate(() => Array.from(document.querySelectorAll('.sidebar .nav-item')).map((b) => b.getAttribute('title')));
    check('collapsed nav items keep tooltips', navTitles.length === 5 && navTitles.every((t) => t && t.length > 0), navTitles.join(' / '));
    const ariaExpanded = await page.locator('.sidebar-toggle').getAttribute('aria-expanded');
    check('toggle exposes collapsed state', ariaExpanded === 'false', `aria-expanded=${ariaExpanded}`);
    const persisted = await page.evaluate(() => window.gh.settings.get().then((r) => r.settings.sidebarCollapsed));
    check('collapsed state is persisted in settings', persisted === true, `sidebarCollapsed=${persisted}`);
    const collapsedAudit = await page.evaluate(() => {
      const side = document.querySelector('.sidebar').getBoundingClientRect();
      const foot = document.querySelector('.route-mini').getBoundingClientRect();
      const toggle = document.querySelector('.sidebar-toggle').getBoundingClientRect();
      const content = document.getElementById('content');
      return {
        footInside: foot.left >= side.left - 1 && foot.right <= side.right + 1 && foot.bottom <= side.bottom + 1 && foot.width > 0,
        toggleVisible: toggle.width > 0 && toggle.height > 0 && toggle.top >= 0,
        contentOverflow: content.scrollWidth > content.clientWidth + 1,
        docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });
    check('collapsed rail has no overflow and keeps footer visible', collapsedAudit.footInside && collapsedAudit.toggleVisible && !collapsedAudit.contentOverflow && !collapsedAudit.docOverflow, JSON.stringify(collapsedAudit));
    await shot('feat-01-sidebar-collapsed');

    // Navigation still works from the collapsed rail.
    await page.locator('.sidebar-nav .nav-item').nth(3).click();
    await page.waitForSelector('.downloads-page', { timeout: 8000 });
    check('navigation works from the collapsed rail', true);

    // Toggle button expands back.
    await page.locator('.sidebar-toggle').click();
    await sleep(420);
    const w2 = await sidebarWidth(page);
    check('toggle button expands the sidebar', Math.abs(w2 - 228) <= 1, `w=${w2}`);
    // Ctrl+B shortcut.
    await page.keyboard.press('Control+b');
    await sleep(380);
    const w3 = await sidebarWidth(page);
    check('Ctrl+B collapses the sidebar', Math.abs(w3 - 64) <= 1, `w=${w3}`);
    await page.keyboard.press('Control+b');
    await sleep(380);
    const w4 = await sidebarWidth(page);
    check('Ctrl+B expands the sidebar again', Math.abs(w4 - 228) <= 1, `w=${w4}`);

    // ---------------------------------------------------------- fluid content width
    const m1380 = await contentMetrics(page);
    check('page fills the content area at 1380px', m1380.maxW === 'none' && Math.abs(m1380.pw - m1380.cw) <= 1 && !m1380.contentOverflow, `page=${m1380.pw} content=${m1380.cw} maxW=${m1380.maxW}`);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await sleep(380);
    const m1920 = await contentMetrics(page);
    check('page fills the content area at 1920px (expanded)', Math.abs(m1920.pw - m1920.cw) <= 1 && m1920.cw >= 1600 && !m1920.contentOverflow && !m1920.docOverflow, `page=${m1920.pw} content=${m1920.cw}`);
    await page.locator('.sidebar-toggle').click();
    await sleep(420);
    const m1920c = await contentMetrics(page);
    check('content uses freed width at 1920px (collapsed)', Math.abs(m1920c.pw - m1920c.cw) <= 1 && m1920c.cw >= 1830 && !m1920c.contentOverflow, `page=${m1920c.pw} content=${m1920c.cw}`);
    await page.setViewportSize({ width: 980, height: 640 });
    await sleep(380);
    const m980c = await contentMetrics(page);
    check('collapsed layout fits at 980px without overflow', Math.abs(m980c.pw - m980c.cw) <= 1 && !m980c.contentOverflow && !m980c.docOverflow, `page=${m980c.pw} content=${m980c.cw}`);
    await page.locator('.sidebar-toggle').click();
    await sleep(420);
    const m980 = await contentMetrics(page);
    const headerFit = await page.evaluate(() => {
      const brand = document.querySelector('.brand');
      const text = document.querySelector('.brand-text');
      const side = document.querySelector('.sidebar');
      const toggle = document.querySelector('.sidebar-toggle');
      const br = brand.getBoundingClientRect(); const tr = toggle.getBoundingClientRect(); const sr = side.getBoundingClientRect();
      return {
        sideW: Math.round(sr.width),
        brandTextOverflow: text.scrollWidth > text.clientWidth + 1,
        brandOverflow: brand.scrollWidth > brand.clientWidth + 1,
        toggleInside: tr.right <= sr.right + 1 && tr.left >= sr.left - 1 && br.right <= tr.left + 1,
        navLabelOk: Array.from(document.querySelectorAll('.sidebar .nav-label')).every((el) => getComputedStyle(el).display !== 'none' && el.scrollWidth <= el.clientWidth + 1),
      };
    });
    check('expanded sidebar header fits at 980px (204px rail)', !headerFit.brandTextOverflow && !headerFit.brandOverflow && headerFit.toggleInside && headerFit.navLabelOk, JSON.stringify(headerFit));
    check('page fills content area at 980px expanded', Math.abs(m980.pw - m980.cw) <= 1 && !m980.contentOverflow && !m980.docOverflow, `page=${m980.pw} content=${m980.cw}`);
    await page.setViewportSize({ width: 1380, height: 880 });
    await sleep(400);

    // ---------------------------------------------------------- download manager
    const dlNav = page.locator('.sidebar-nav .nav-item', { hasText: '下载管理' });
    const rows = () => page.locator('.dl-row').count();
    check('sidebar exposes download manager entry with badge', (await dlNav.locator('.nav-count').textContent()).trim() === '5', `badge=${await dlNav.locator('.nav-count').textContent()}`);
    check('download manager lists all seeded records', await rows() === 5, `rows=${await rows()}`);
    const statVals = await page.locator('.dl-stat-v').allInnerTexts();
    check('download stats summarise records and disk state', /5/.test(statVals[0]) && /4/.test(statVals[1]) && /1/.test(statVals[3]), statVals.map((s) => s.replace(/\s+/g, ' ')).join(' | '));
    const dirPath = await page.locator('.dl-dir-path').innerText();
    check('manager shows downloads directory', dirPath.trim() === DL_DIR, dirPath);
    await shot('feat-02-downloads-list');

    // Search + status filter
    const search = page.locator('.dl-search input');
    await search.fill('demo-clear-c'); await sleep(220);
    check('search filters downloads by filename', await rows() === 1, `rows=${await rows()}`);
    await search.fill('demo/gamma'); await sleep(220);
    check('search filters downloads by repo', await rows() === 1, `rows=${await rows()}`);
    await search.fill(''); await sleep(220);
    await page.locator('.dl-toolbar .seg button', { hasText: '文件已移除' }).click(); await sleep(220);
    check('status filter shows only missing files', await rows() === 1 && (await page.locator('.dl-row .dl-name').innerText()).includes('gone-missing.bin'), `rows=${await rows()}`);
    await page.locator('.dl-toolbar .seg button', { hasText: '本地存在' }).click(); await sleep(220);
    check('status filter shows only present files', await rows() === 4, `rows=${await rows()}`);
    await page.locator('.dl-toolbar .seg button', { hasText: '全部' }).click(); await sleep(220);

    // Copy path
    const rowA = page.locator('.dl-row', { hasText: 'demo-keep-a.bin' });
    await rowA.locator('button[aria-label="复制文件路径"]').click(); await sleep(200);
    const clip = await page.evaluate(() => window.gh.app.readClipboard().then((r) => r.text));
    check('copy path puts the absolute path on the clipboard', clip === path.join(DL_DIR, 'demo-keep-a.bin'), clip);

    // Remove record only (file stays)
    await rowA.locator('button[aria-label="移除下载记录"]').click();
    await page.waitForFunction(() => document.querySelectorAll('.dl-row').length === 4, null, { timeout: 5000 });
    const afterRemove = await page.evaluate(() => window.gh.downloads.history().then((r) => r.items));
    check('removing a record keeps the local file', fs.existsSync(path.join(DL_DIR, 'demo-keep-a.bin')) && afterRemove.length === 4 && !afterRemove.some((i) => i.id === 'rec-a'), `items=${afterRemove.length}`);
    check('sidebar badge follows history changes', (await dlNav.locator('.nav-count').textContent()).trim() === '4', `badge=${await dlNav.locator('.nav-count').textContent()}`);

    // Delete one local file (record + disk)
    const rowB = page.locator('.dl-row', { hasText: 'demo-delete-b.bin' });
    await rowB.locator('button[aria-label="删除本地文件"]').click();
    await page.waitForSelector('.modal', { timeout: 4000 });
    const modalText = await page.locator('.modal').innerText();
    check('delete-file dialog names the file and warns', modalText.includes('demo-delete-b.bin') && /不可撤销/.test(modalText), modalText.replace(/\s+/g, ' ').slice(0, 90));
    await shot('feat-03-delete-confirm');
    await page.locator('.modal-foot .btn', { hasText: '删除文件并移除记录' }).click();
    await page.waitForFunction(() => document.querySelectorAll('.dl-row').length === 3, null, { timeout: 6000 });
    const afterDel = await page.evaluate(() => window.gh.downloads.history().then((r) => r.items));
    check('deleting a local file removes both file and record', !fs.existsSync(path.join(DL_DIR, 'demo-delete-b.bin')) && afterDel.length === 3 && !afterDel.some((i) => i.id === 'rec-b'), `items=${afterDel.length}`);

    // Clear records only (files stay)
    await page.locator('.dl-toolbar button', { hasText: '清空记录' }).click();
    await page.waitForSelector('.modal', { timeout: 4000 });
    const clearText = await page.locator('.modal').innerText();
    check('clear dialog explains local files are kept', /不会删除|继续保留/.test(clearText), clearText.replace(/\s+/g, ' ').slice(0, 80));
    await page.locator('.modal-foot .btn', { hasText: '清空记录' }).click();
    await page.waitForSelector('.downloads-page .empty-state', { timeout: 6000 });
    const histAfterClear = await page.evaluate(() => window.gh.downloads.history().then((r) => r.items));
    const filesKept = fs.existsSync(path.join(DL_DIR, 'demo-clear-c.bin')) && fs.existsSync(path.join(DL_DIR, 'demo-keep-d.bin'));
    check('clearing records leaves local files on disk', histAfterClear.length === 0 && filesKept, `items=${histAfterClear.length}`);
    check('empty state appears after clearing', (await page.locator('.downloads-page .empty-state .empty-title').innerText()).includes('还没有下载记录'));
    await shot('feat-04-downloads-empty');

    // ---------------------------------------------------------- mouse side buttons
    // Build a clean three-step history: home -> downloads -> settings.
    await page.locator('.sidebar-nav .nav-item', { hasText: '发现' }).click();
    await page.waitForSelector('.home-hero', { timeout: 8000 });
    await page.locator('.sidebar-nav .nav-item', { hasText: '下载管理' }).click();
    await page.waitForSelector('.downloads-page', { timeout: 8000 });
    await page.locator('.sidebar-nav .nav-item', { hasText: '线路与设置' }).click();
    await page.waitForSelector('.set-card', { timeout: 8000 });
    await sleep(300);

    const cdp = await page.context().newCDPSession(page);
    const mouseSide = async (button) => {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 420, button, clickCount: 1 });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 420, button, clickCount: 1 });
      await sleep(420);
    };
    const domSide = async (button) => {
      await page.evaluate((b) => { window.dispatchEvent(new MouseEvent('mouseup', { button: b, bubbles: true, cancelable: true })); }, button);
      await sleep(360);
    };

    // Synthetic rapid double back: must only move one step.
    await page.evaluate(() => {
      window.dispatchEvent(new MouseEvent('mouseup', { button: 3, bubbles: true, cancelable: true }));
      window.dispatchEvent(new MouseEvent('mouseup', { button: 3, bubbles: true, cancelable: true }));
    });
    await sleep(380);
    check('rapid duplicate back events move only one step', await page.locator('.downloads-page').count() === 1, `downloads=${await page.locator('.downloads-page').count()}`);
    await sleep(220);
    await mouseSide('forward');
    check('CDP mouse forward button returns to settings', await page.locator('.set-card').count() > 0, '');
    await mouseSide('back');
    check('CDP mouse back button returns to downloads', await page.locator('.downloads-page').count() === 1, '');
    await mouseSide('back');
    check('CDP mouse back button reaches home', await page.locator('.home-hero').count() === 1, '');
    await mouseSide('forward');
    check('CDP mouse forward button reaches downloads', await page.locator('.downloads-page').count() === 1, '');
    await domSide(4);
    check('DOM forward side button reaches settings', await page.locator('.set-card').count() > 0, '');
    await domSide(3);
    check('DOM back side button returns to downloads', await page.locator('.downloads-page').count() === 1, '');
    await shot('feat-05-after-mouse-nav');

    await app.close();
    currentApp = null;

    // ================================================================== Launch 2
    // Fresh seed: verify settings entry point and destructive bulk clear.
    seedProfile();
    app = await openApp({ consoleErrors, pageErrors });
    currentApp = app;
    ({ page, shot } = app);
    await page.locator('.sidebar-nav .nav-item', { hasText: '线路与设置' }).click();
    await page.waitForSelector('.set-card', { timeout: 8000 });
    await sleep(300);

    // Language switch: English applies instantly, persists, and switches back.
    await page.locator('.set-row button', { hasText: /^English$/ }).click();
    await page.waitForFunction(() => /Discover/.test(document.querySelector('.sidebar-nav .nav-item')?.innerText || ''), null, { timeout: 5000 });
    const enState = await page.evaluate(() => window.gh.settings.get().then((r) => ({ lang: r.settings.language, htmlLang: document.documentElement.lang })));
    const enNavLabels = await page.locator('.sidebar-nav .nav-label').allTextContents();
    const enPageText = await page.locator('.page').innerText();
    check('switching to English localizes the UI instantly', enState.lang === 'en-US' && enState.htmlLang === 'en' && enNavLabels.includes('Downloads') && enNavLabels.includes('Routes & Settings'), `${enState.lang}/${enState.htmlLang} [${enNavLabels.join(', ')}]`);
    check('English copy renders across the settings page', enPageText.includes('Interface language') && enPageText.includes('Routes & Settings'), enPageText.slice(0, 60).replace(/\s+/g, ' '));
    await page.locator('.set-row button', { hasText: '简体中文' }).click();
    await page.waitForFunction(() => /发现/.test(document.querySelector('.sidebar-nav .nav-item')?.innerText || ''), null, { timeout: 5000 });
    const zhBack = await page.evaluate(() => window.gh.settings.get().then((r) => r.settings.language));
    check('switching back to Chinese restores the UI', zhBack === 'zh-CN', `language=${zhBack}`);

    const manageBtn = page.locator('.set-card button', { hasText: '管理全部' });
    await manageBtn.first().click();
    await page.waitForSelector('.downloads-page', { timeout: 8000 });
    check('settings download section links to the manager', await rows() === 5, `rows=${await rows()}`);

    await page.locator('.dl-toolbar button', { hasText: '清空并删除文件' }).click();
    await page.waitForSelector('.modal', { timeout: 4000 });
    const bulkText = await page.locator('.modal').innerText();
    check('bulk delete dialog states file count and irreversibility', /4/.test(bulkText) && /不可撤销/.test(bulkText), bulkText.replace(/\s+/g, ' ').slice(0, 110));
    await shot('feat-06-clear-files-confirm');
    await page.locator('.modal-foot .btn', { hasText: '删除文件并清空记录' }).click();
    await page.waitForSelector('.downloads-page .empty-state', { timeout: 8000 });
    const hist2 = await page.evaluate(() => window.gh.downloads.history().then((r) => r.items));
    const remainingFiles = fs.readdirSync(DL_DIR);
    check('bulk clear removes records and deletes recorded files', hist2.length === 0 && remainingFiles.length === 0, `history=${hist2.length} files=[${remainingFiles.join(',')}]`);
    await app.close();
    currentApp = null;

    check('no renderer page errors', pageErrors.length === 0, pageErrors.slice(0, 2).join(' | '));
    const failed = results.filter((r) => !r.ok);
    console.log(`\n==== ${results.length - failed.length}/${results.length} feature checks passed ====`);
    if (failed.length) console.log('FAILED:\n' + failed.map((f) => `${f.name} :: ${f.detail}`).join('\n'));
    if (consoleErrors.length) console.log('console errors (non-network):', consoleErrors.slice(0, 5).join(' | '));
    process.exitCode = failed.length ? 1 : 0;
  } catch (err) {
    console.error('Feature E2E error:', err);
    process.exitCode = 1;
  } finally {
    if (currentApp) { try { await currentApp.close(); } catch { /* ignore */ } }
  }
}

main();
