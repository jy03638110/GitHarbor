// Capture README screenshots for both UI languages plus hero banners.
// Uses the real built Electron app over CDP with an isolated profile, seeded
// demo download records and demo recent repositories. Requires network access
// (GitHub pages are loaded for realistic screenshots) and a prior `npm run build`.
//
// Usage: node scripts/capture-docs.cjs
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.GH_DOCS_PORT || 9358);
const PROFILE = path.join(ROOT, '.tmp-e2e', 'profile-docs');
const DL_DIR = path.join(ROOT, '.tmp-e2e', 'docs-downloads');
const SHOTS_DIR = path.join(ROOT, 'docs', 'screenshots');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEMO_DOWNLOADS = [
  { id: 'doc-1', file: 'electron-v45.8.3-win32-x64.zip', repo: 'electron/electron', tag: 'v45.8.3', size: 113665638, exists: true, ageMin: 12 },
  { id: 'doc-2', file: 'electron-v45.8.3-win32-arm64.zip', repo: 'electron/electron', tag: 'v45.8.3', size: 106535321, exists: true, ageMin: 95 },
  { id: 'doc-3', file: 'SHASUMS256.txt', repo: 'electron/electron', tag: 'v45.8.3', size: 6740, exists: true, ageMin: 180 },
  { id: 'doc-4', file: 'electron-v45.8.3-win32-ia32.zip', repo: 'electron/electron', tag: 'v45.8.3', size: 101921587, exists: false, ageMin: 1500 },
];

function seed() {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.rmSync(DL_DIR, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  fs.mkdirSync(DL_DIR, { recursive: true });
  for (const sub of ['zh', 'en']) fs.mkdirSync(path.join(SHOTS_DIR, sub), { recursive: true });
  const now = Date.now();
  for (const d of DEMO_DOWNLOADS) {
    if (!d.exists) continue;
    const p = path.join(DL_DIR, d.file);
    fs.writeFileSync(p, '');
    fs.truncateSync(p, d.size); // cheap sparse-ish demo file with a realistic size
  }
  const history = DEMO_DOWNLOADS.map((d) => ({
    id: d.id, file: d.file, repo: d.repo, tag: d.tag, size: d.size,
    path: path.join(DL_DIR, d.file), ts: now - d.ageMin * 60000,
  }));
  fs.writeFileSync(path.join(PROFILE, 'downloads.json'), JSON.stringify({ history }, null, 2));
  fs.writeFileSync(path.join(PROFILE, 'settings.json'), JSON.stringify({
    settings: {
      language: 'zh-CN',
      onboarded: true,
      recent: [
        { owner: 'electron', repo: 'electron', ts: now - 3 * 60000 },
        { owner: 'microsoft', repo: 'vscode', ts: now - 26 * 60000 },
        { owner: 'ollama', repo: 'ollama', ts: now - 130 * 60000 },
        { owner: 'langgenius', repo: 'dify', ts: now - 300 * 60000 },
      ],
    },
  }, null, 2));
}

async function captureLanguage(page, lang) {
  const dir = path.join(SHOTS_DIR, lang);
  const shot = async (name) => { await page.screenshot({ path: path.join(dir, `${name}.png`) }); console.log(`  saved ${lang}/${name}.png`); };
  // Each step is isolated: a transient network / rate-limit failure skips just
  // that screenshot (keeping any previously captured file) and moves on.
  const step = async (name, fn) => {
    try {
      await fn();
    } catch (err) {
      console.warn(`  [skip] ${lang}/${name}: ${String((err && err.message) || err).split('\n')[0]}`);
      try { await page.keyboard.press('Escape'); } catch { /* ignore */ }
    }
  };
  const settle = (ms = 650) => sleep(ms);
  const goHome = async () => {
    await page.locator('.sidebar-nav .nav-item').nth(0).click();
    await page.waitForSelector('.home-hero', { timeout: 10000 });
    await page.waitForSelector('.repo-card', { timeout: 25000 });
    await settle(900);
    await page.locator('#content').evaluate((el) => { el.scrollTop = 0; });
    await settle(300);
  };
  const submitAddress = async (text, waitFor) => {
    await page.locator('.address-input').click();
    await page.locator('.address-input').fill(text);
    await page.locator('.address-input').press('Enter');
    await page.waitForSelector(waitFor, { timeout: 30000 });
    await settle(900);
  };

  // 1. Home
  await step('home', async () => {
    await goHome();
    await shot('home');
  });

  // 2. Sidebar collapsed
  await step('sidebar-collapsed', async () => {
    await page.locator('.sidebar-nav .nav-item').nth(0).click();
    await page.waitForSelector('.home-hero', { timeout: 10000 });
    await settle(500);
    await page.locator('.sidebar-toggle').click();
    await settle(600);
    try {
      await shot('sidebar-collapsed');
    } finally {
      await page.locator('.sidebar-toggle').click();
      await settle(600);
    }
  });

  // 3. Quick start guide modal
  await step('quick-start', async () => {
    await page.locator('.topbar-help').click();
    await page.waitForSelector('.modal', { timeout: 5000 });
    await settle(500);
    try {
      await shot('quick-start');
    } finally {
      await page.keyboard.press('Escape');
      await settle(350);
    }
  });

  // 4. Repository overview
  await step('repo-overview', async () => {
    await submitAddress('https://github.com/electron/electron', '.repo-header');
    await page.waitForSelector('.readme-body .markdown-body', { timeout: 25000 }).catch(() => {});
    await settle(1100);
    if ((await page.locator('.repo-header').count()) === 0) throw new Error('repository header missing');
    await shot('repo-overview');
  });

  // 5. Files tab with source preview
  await step('files-preview', async () => {
    await page.getByRole('tab', { name: /文件|Files/ }).click();
    await page.waitForSelector('.tree-row', { timeout: 25000 });
    await page.locator('.tree-search input').fill('package.json');
    await settle(300);
    await page.locator('.tree-row').first().click();
    await page.waitForSelector('.code-box, .markdown-body', { timeout: 25000 });
    await settle(700);
    await shot('files-preview');
  });

  // 6. Issues
  await step('issues', async () => {
    await page.getByRole('tab', { name: /问题|Issues/ }).click();
    await page.waitForSelector('.issues-toolbar', { timeout: 20000 });
    await page.waitForSelector('.issue-row', { timeout: 30000 });
    await settle(600);
    await page.locator('#content').evaluate((el) => { el.scrollTop = 0; });
    await settle(250);
    await shot('issues');
  });

  // 7. Releases
  await step('releases', async () => {
    await page.getByRole('tab', { name: /版本发布|Releases/ }).click();
    await page.waitForSelector('.release-item', { timeout: 35000 });
    await settle(900);
    await shot('releases');
  });

  // 8. Search
  await step('search', async () => {
    await submitAddress('rust web framework', '.repo-grid .repo-card');
    await shot('search');
  });

  // 9. Downloads manager (anonymize the demo download path for the screenshot)
  await step('downloads', async () => {
    await page.locator('.sidebar-nav .nav-item').nth(3).click();
    await page.waitForSelector('.downloads-page .dl-row', { timeout: 10000 });
    await settle(600);
    await page.evaluate(() => {
      const prettyDir = 'C:\\Users\\demo\\Downloads\\GitHarbor';
      const dirEl = document.querySelector('.dl-dir-path');
      if (dirEl) dirEl.textContent = prettyDir;
      document.querySelectorAll('.dl-row').forEach((row) => {
        const p = row.querySelector('.dl-path');
        const nameEl = row.querySelector('.dl-name');
        if (p && nameEl) p.textContent = `${prettyDir}\\${nameEl.textContent.trim()}`;
      });
    });
    await settle(200);
    await shot('downloads');
  });

  // 10. Settings (top) + language preference row
  await step('settings', async () => {
    await page.locator('.sidebar-nav .nav-item').nth(4).click();
    await page.waitForSelector('.set-card', { timeout: 10000 });
    await settle(1000);
    await page.locator('#content').evaluate((el) => { el.scrollTop = 0; });
    await settle(250);
    await shot('settings');
  });
  await step('language-switch', async () => {
    const langLabel = lang === 'zh' ? '界面语言' : 'Interface language';
    await page.locator('.set-row .k', { hasText: langLabel }).first().scrollIntoViewIfNeeded();
    await settle(450);
    await page.locator('#content').evaluate((el) => { el.scrollTop = Math.max(0, el.scrollTop - 110); });
    await settle(350);
    await shot('language-switch');
  });
  // Return to the top of Settings so the next language pass starts cleanly.
  await page.locator('#content').evaluate((el) => { el.scrollTop = 0; }).catch(() => {});
}

async function makeBanner(page, lang, homePngPath) {
  const b64 = fs.readFileSync(homePngPath).toString('base64');
  const isZh = lang === 'zh';
  const copy = isZh ? {
    titleA: '稳定、快速访问',
    titleB: 'GitHub 的桌面工作台',
    sub: '多线路自动选线 · 源码与 Issues 浏览 · 应用内直接下载发布包',
    chips: ['开源 Apache-2.0', 'Windows 10 / 11', '简体中文 / English', '免安装便携版'],
    caption: '跨过网络波动，直达 GitHub 核心内容',
  } : {
    titleA: 'The desktop',
    titleB: 'workbench for GitHub',
    sub: 'Smart route failover · Source & issues · In-app downloads',
    chips: ['Open source Apache-2.0', 'Windows 10 / 11', 'English / 简体中文', 'Portable build'],
    caption: 'Every repository, within reach',
  };
  const font = isZh
    ? "'Microsoft YaHei UI','Microsoft YaHei','PingFang SC','Segoe UI',sans-serif"
    : "'Segoe UI','Manrope','Helvetica Neue',Arial,sans-serif";
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{width:1600px;height:560px;overflow:hidden;background:#f4f1ea;font-family:${font};color:#18232c;position:relative}
    .bg{position:absolute;inset:0;background:
      radial-gradient(700px 420px at 8% -10%, #fbeed8 0%, rgba(251,238,216,0) 70%),
      radial-gradient(560px 420px at 96% 110%, #e2f2ee 0%, rgba(226,242,238,0) 72%),
      linear-gradient(135deg,#f7f4ed 0%,#f1ede3 100%)}
    .dots{position:absolute;inset:0;background-image:radial-gradient(rgba(24,35,44,.10) 1.1px, transparent 1.1px);background-size:26px 26px;mask-image:linear-gradient(110deg, rgba(0,0,0,.75), rgba(0,0,0,0) 62%)}
    .inner{position:absolute;inset:0;padding:58px 0 0 68px;display:flex}
    .left{width:640px;flex:none;position:relative;z-index:2}
    .brand{display:flex;align-items:center;gap:14px;margin-bottom:38px}
    .mark{width:54px;height:54px;border-radius:15px;background:linear-gradient(155deg,#1d2c39,#0d151c);display:grid;place-items:center;box-shadow:0 12px 24px -12px rgba(13,21,28,.6)}
    .brand-name{font-size:25px;font-weight:800;letter-spacing:-.02em}
    .brand-sub{font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#8d979f;margin-top:2px}
    h1{font-size:${isZh ? '60px' : '58px'};line-height:1.14;letter-spacing:${isZh ? '-.02em' : '-.03em'};font-weight:800}
    h1 em{font-style:normal;color:#c97c1e}
    .sub{margin-top:24px;font-size:19px;line-height:1.6;color:#52606b;max-width:560px}
    .chips{display:flex;gap:10px;flex-wrap:wrap;margin-top:34px}
    .chip{display:inline-flex;align-items:center;gap:8px;height:34px;padding:0 14px;border-radius:99px;background:rgba(255,253,249,.85);border:1px solid #e0d9ca;font-size:13.5px;font-weight:650;color:#2c3a45;box-shadow:0 1px 2px rgba(24,35,44,.04)}
    .chip i{width:7px;height:7px;border-radius:50%;background:#e89b3c;flex:none}
    .caption{position:absolute;left:0;bottom:44px;font-size:13.5px;font-weight:650;letter-spacing:.04em;color:#8d979f}
    .stage{position:absolute;right:-26px;top:58px;width:900px;height:560px;z-index:1}
    .frame{width:880px;border-radius:18px;overflow:hidden;background:#fffdf9;border:1px solid rgba(24,35,44,.12);box-shadow:0 40px 80px -30px rgba(24,35,44,.5),0 4px 14px rgba(24,35,44,.08);transform:rotate(-1.1deg);transform-origin:top left}
    .bar{height:30px;background:#f3efe5;display:flex;align-items:center;gap:6px;padding:0 12px;border-bottom:1px solid #e4ded1}
    .bar span{width:9px;height:9px;border-radius:50%;background:#d8d1c2}
    .bar span:nth-child(1){background:#e58f7f}.bar span:nth-child(2){background:#ecc77f}.bar span:nth-child(3){background:#9bc9a4}
    .url{margin-left:10px;height:18px;flex:1;max-width:300px;border-radius:99px;background:#fffdf9;border:1px solid #e4ded1;font-size:10px;color:#8d979f;display:flex;align-items:center;padding:0 10px;font-family:Consolas,monospace}
    .frame img{display:block;width:100%}
  </style></head><body>
    <div class="bg"></div><div class="dots"></div>
    <div class="inner">
      <div class="left">
        <div class="brand">
          <div class="mark">
            <svg width="34" height="34" viewBox="0 0 40 40" fill="none"><path d="M31.5 13.2A14.2 14.2 0 1 0 34.2 20.2H23.6" stroke="#f7f1e3" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="17.4" cy="20" r="4.1" fill="#f3b04b"/><circle cx="16.1" cy="18.7" r="1.25" fill="#ffe0a8"/></svg>
          </div>
          <div>
            <div class="brand-name">GitHarbor</div>
            <div class="brand-sub">${isZh ? 'GitHub 桌面工作台' : 'GitHub desktop workbench'}</div>
          </div>
        </div>
        <h1>${copy.titleA}<br><em>${copy.titleB}</em></h1>
        <div class="sub">${copy.sub}</div>
        <div class="chips">${copy.chips.map((c) => `<span class="chip"><i></i>${c}</span>`).join('')}</div>
        <div class="caption">${copy.caption}</div>
      </div>
    </div>
    <div class="stage">
      <div class="frame">
        <div class="bar"><span></span><span></span><span></span><div class="url">githarbor://discover</div></div>
        <img src="data:image/png;base64,${b64}">
      </div>
    </div>
  </body></html>`;
  // Render the banner on the existing CDP page after the app session ends.
  await page.setViewportSize({ width: 1600, height: 560 });
  await page.setContent(html, { waitUntil: 'load' });
  await sleep(350);
  const out = path.join(SHOTS_DIR, `banner-${lang}.png`);
  await page.screenshot({ path: out });
  console.log(`  saved banner-${lang}.png`);
}

async function main() {
  seed();
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS;
  env.GITHARBOR_DEBUG_PORT = String(PORT);
  env.GITHARBOR_TEST_USERDATA = PROFILE;
  env.GITHARBOR_E2E_PORT = String(PORT);
  env.GITHARBOR_DOWNLOADS_DIR = DL_DIR;
  const child = spawn(ELECTRON, [path.join(ROOT, 'scripts', 'e2e-harness.cjs')], { cwd: ROOT, env, stdio: 'pipe' });
  let browser;
  try {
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
    page.on('pageerror', (e) => console.error('pageerror:', String(e).slice(0, 200)));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForSelector('.window', { timeout: 20000 });
    await page.waitForSelector('.repo-card, .error-state', { timeout: 30000 });
    await sleep(800);

    console.log('[docs] capturing zh-CN screenshots…');
    await captureLanguage(page, 'zh');

    console.log('[docs] switching to English…');
    await page.evaluate(() => window.gh.settings.update({ language: 'en-US' }));
    await page.waitForFunction(() => /Discover/.test(document.querySelector('.sidebar-nav .nav-item')?.innerText || ''), null, { timeout: 5000 });
    await sleep(500);
    await captureLanguage(page, 'en');

    console.log('[docs] rendering README banners…');
    await makeBanner(page, 'zh', path.join(SHOTS_DIR, 'zh', 'home.png'));
    await makeBanner(page, 'en', path.join(SHOTS_DIR, 'en', 'home.png'));
    console.log('[docs] done.');
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    await sleep(600);
  }
}

main().catch((err) => {
  console.error('[docs] failed:', err);
  process.exit(1);
});
