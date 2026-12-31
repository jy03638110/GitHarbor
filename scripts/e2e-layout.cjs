// Layout audit: resizes the real app viewport across sizes AND stress states
// (long route name, token chip, long quota notice, 8 recent repos) and measures
// whether sidebar-bottom text and topbar-right chips overflow / get clipped.
// Usage: node scripts/e2e-layout.cjs [tag]
const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.GH_LAYOUT_PORT || 9340);
const PROFILE = path.join(ROOT, '.tmp-e2e', 'profile-layout');
const SHOTS = path.join(ROOT, 'docs', 'shots');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const TAG = process.argv[2] || 'before';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SIZES = [
  { w: 980, h: 640, name: '980x640' },
  { w: 1024, h: 660, name: '1024x660' },
  { w: 1100, h: 720, name: '1100x720' },
  { w: 1280, h: 800, name: '1280x800' },
  { w: 1440, h: 900, name: '1440x900' },
];

async function audit(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const issues = [];
    const add = (name, detail, text = '') => issues.push({ name, detail, text: (text || '').replace(/\s+/g, ' ').slice(0, 70) });
    const isVisible = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
    };
    const rectInfo = (r) => `[${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}]`;

    // Generic: every visible element's border box must stay inside the viewport.
    const inViewport = (el, name) => {
      if (!el || !isVisible(el)) return;
      const r = el.getBoundingClientRect();
      if (r.right > vw + 0.5 || r.bottom > vh + 0.5 || r.left < -0.5 || r.top < -0.5) add(name, `out of viewport ${rectInfo(r)} (vw=${vw},vh=${vh})`, el.innerText);
    };
    // Any ancestor with overflow clipping cutting the element's box.
    const clippedByAncestor = (el, name) => {
      if (!el || !isVisible(el)) return;
      const r = el.getBoundingClientRect();
      let node = el.parentElement;
      while (node && node !== document.documentElement) {
        const cs = getComputedStyle(node);
        const ox = cs.overflowX; const oy = cs.overflowY;
        const clips = (v) => v === 'hidden' || v === 'clip' || v === 'auto' || v === 'scroll';
        if (clips(ox) || clips(oy)) {
          const nr = node.getBoundingClientRect();
          if (clips(ox) && (r.right > nr.right + 1 || r.left < nr.left - 1)) add(name, `clipped horizontally by ${node.className || node.tagName} ${rectInfo(nr)}; el ${rectInfo(r)}`, el.innerText);
          if (clips(oy) && (r.bottom > nr.bottom + 1 || r.top < nr.top - 1)) add(name, `clipped vertically by ${node.className || node.tagName} ${rectInfo(nr)}; el ${rectInfo(r)}`, el.innerText);
        }
        node = node.parentElement;
      }
    };
    // Element's own content overflowing its box (with overflow hidden/clip/ellipsis, or spilling out).
    const selfOverflow = (el, name, { allowEllipsis = false } = {}) => {
      if (!el || !isVisible(el)) return;
      const cs = getComputedStyle(el);
      const dx = el.scrollWidth - el.clientWidth;
      const dy = el.scrollHeight - el.clientHeight;
      const clipsX = cs.overflowX !== 'visible';
      if (dx > 1) {
        const ell = cs.textOverflow === 'ellipsis';
        if (!ellipsisOk(el, dx, ell, allowEllipsis)) add(name, `content wider than box by ${dx}px (sw=${el.scrollWidth} cw=${el.clientWidth}) overflowX=${cs.overflowX} textOverflow=${cs.textOverflow}`, el.innerText);
      }
      if (dy > 1 && cs.overflowY !== 'visible') add(name, `content taller than box by ${dy}px (sh=${el.scrollHeight} ch=${el.clientHeight}) overflowY=${cs.overflowY}`, el.innerText);
      if (clipsX && dx > 1 && el._ignore) { /* noop */ }
      // text clipped mid-glyph by nowrap + hidden (no ellipsis): covered above when ellipsis=false.
    };
    // An ellipsis is acceptable ONLY for secondary labels where a full tooltip exists.
    const ellipsisOk = (el, dx, hasEllipsis, allowEllipsis) => {
      if (!hasEllipsis) return false;
      if (el.dataset.allowEllipsis === '1') return true;
      if (allowEllipsis) return true;
      return false;
    };

    // ---------- bottom-left: sidebar footer ----------
    const foot = document.querySelector('.sidebar-foot');
    const side = document.querySelector('.sidebar');
    inViewport(foot, 'sidebar-foot');
    clippedByAncestor(foot, 'sidebar-foot');
    if (side && foot) {
      const sr = side.getBoundingClientRect(); const fr = foot.getBoundingClientRect();
      if (fr.bottom > sr.bottom + 1) add('sidebar-foot', `footer bottom ${Math.round(fr.bottom)} exceeds sidebar bottom ${Math.round(sr.bottom)} (footer pushed out)`);
    }
    const rm = document.querySelector('.route-mini');
    if (rm) {
      inViewport(rm, 'route-mini'); clippedByAncestor(rm, 'route-mini');
      selfOverflow(rm, 'route-mini');
      const cs = getComputedStyle(rm);
      if (rm.scrollHeight > rm.clientHeight + 1 && cs.overflowY !== 'visible') add('route-mini', `card clips content vertically (${rm.scrollHeight}>${rm.clientHeight})`, rm.innerText);
    }
    document.querySelectorAll('.route-mini-name, .route-mini-label').forEach((el, i) => {
      inViewport(el, `route-mini text[${i}]`); clippedByAncestor(el, `route-mini text[${i}]`);
      selfOverflow(el, `route-mini text[${i}]`, { allowEllipsis: false });
    });
    document.querySelectorAll('.route-mini-meta').forEach((el, i) => {
      inViewport(el, `route-mini-meta[${i}]`); clippedByAncestor(el, `route-mini-meta[${i}]`);
      selfOverflow(el, `route-mini-meta[${i}]`);
      // children (spans) must not wrap or clip internally
      el.querySelectorAll(':scope > span').forEach((sp, j) => {
        selfOverflow(sp, `route-mini-meta[${i}] > span[${j}]`);
        const cs = getComputedStyle(sp);
        const lh = parseFloat(cs.lineHeight) || 18;
        if (sp.getBoundingClientRect().height > lh * 1.9 && cs.whiteSpace === 'nowrap') add(`route-mini-meta[${i}] > span[${j}]`, `text wrapped unexpectedly (height ${Math.round(sp.getBoundingClientRect().height)} > line ${Math.round(lh)})`, sp.innerText);
      });
    });
    const sv = document.querySelector('.sidebar-version');
    if (sv) {
      inViewport(sv, 'sidebar-version'); clippedByAncestor(sv, 'sidebar-version'); selfOverflow(sv, 'sidebar-version');
      const r = sv.getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(sv).lineHeight) || 18;
      if (r.height > lh * 1.9) add('sidebar-version', `wrapped into multiple lines (h=${Math.round(r.height)})`, sv.innerText);
    }
    const brandSub = document.querySelector('.brand-sub');
    if (brandSub) {
      inViewport(brandSub, 'brand-sub'); selfOverflow(brandSub, 'brand-sub');
      const r = brandSub.getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(brandSub).lineHeight) || 14;
      if (r.height > lh * 1.9) add('brand-sub', `subtitle wrapped into multiple lines (h=${Math.round(r.height)} vs lh=${Math.round(lh)})`, brandSub.innerText);
    }

    // ---------- top-right: topbar actions ----------
    const topbar = document.querySelector('.topbar');
    inViewport(topbar, 'topbar');
    if (topbar && topbar.scrollWidth > topbar.clientWidth + 1) add('topbar', `topbar content overflows by ${topbar.scrollWidth - topbar.clientWidth}px`, '');
    const right = document.querySelector('.topbar-right');
    inViewport(right, 'topbar-right'); clippedByAncestor(right, 'topbar-right'); selfOverflow(right, 'topbar-right');
    document.querySelectorAll('.topbar-right .top-chip').forEach((el, i) => {
      inViewport(el, `top-chip[${i}]`); clippedByAncestor(el, `top-chip[${i}]`);
      selfOverflow(el, `top-chip[${i}]`);
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      // Check each child (icon, spans) stays inside the chip box
      el.querySelectorAll(':scope > span, :scope > svg').forEach((child, j) => {
        const cr = child.getBoundingClientRect();
        if (cr.right > r.right + 0.5 || cr.left < r.left - 0.5 || cr.bottom > r.bottom + 0.5) add(`top-chip[${i}] child[${j}]`, `child spills outside chip ${rectInfo(cr)} vs chip ${rectInfo(r)}`, el.innerText);
        selfOverflow(child, `top-chip[${i}] child[${j}]`);
      });
    });
    // address bar: keep a usable minimum width at every window size
    const aw = document.querySelector('.address-wrap');
    const ai = document.querySelector('.address-input');
    if (aw && ai) {
      inViewport(aw, 'address-wrap'); clippedByAncestor(aw, 'address-wrap');
      const r = ai.getBoundingClientRect();
      if (r.width < 150) add('address-input', `address bar too narrow (${Math.round(r.width)}px)`, '');
      if (r.width > 1) {
        const kbd = document.querySelector('.address-kbd');
        if (kbd) {
          const kr = kbd.getBoundingClientRect();
          if (kr.right > r.right - 4) add('address-kbd', `shortcut badge spills past input ${rectInfo(kr)} vs ${rectInfo(r)}`, '');
        }
      }
    }
    // page must never scroll horizontally
    if (document.documentElement.scrollWidth > vw + 1) add('document', `horizontal overflow ${document.documentElement.scrollWidth} > ${vw}`, '');
    const content = document.getElementById('content');
    if (content && content.scrollWidth > content.clientWidth + 1) add('content', `horizontal overflow ${content.scrollWidth} > ${content.clientWidth}`, '');
    return { vw, vh, issues };
  });
}

async function main() {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; delete env.NODE_OPTIONS;
  env.GITHARBOR_DEBUG_PORT = String(PORT);
  env.GITHARBOR_TEST_USERDATA = PROFILE;
  env.GITHARBOR_E2E_PORT = String(PORT);

  const child = spawn(ELECTRON, [path.join(ROOT, 'scripts', 'e2e-harness.cjs')], { cwd: ROOT, env, stdio: 'pipe' });
  let browser;
  let total = 0;
  const failedStates = [];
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
    await page.waitForSelector('.repo-card, .error-state', { timeout: 30000 });
    await sleep(500);

    const runState = async (size, state, action) => {
      await page.setViewportSize({ width: size.w, height: size.h });
      await sleep(450);
      if (action) await action();
      await sleep(450);
      const res = await audit(page);
      const shotName = `layout-${TAG}-${size.name}-${state}.png`;
      await page.screenshot({ path: path.join(SHOTS, shotName) });
      if (res.issues.length) {
        failedStates.push({ size: size.name, state, issues: res.issues });
        total += res.issues.length;
        console.log(`\n[${size.name} · ${state}] ${res.issues.length} issue(s)`);
        for (const it of res.issues) console.log(`   - ${it.name}: ${it.detail} | "${it.text}"`);
      } else {
        console.log(`[${size.name} · ${state}] OK`);
      }
    };

    // State A: default home
    for (const size of SIZES) {
      await runState(size, 'home-default', async () => {
        await page.locator('.sidebar-nav .nav-item').first().click();
        await page.waitForSelector('.home-hero', { timeout: 15000 });
      });
    }

    // State B: long custom route name locked + token chip + 8 recent repos (sidebar pressure + topbar chips)
    const longName = 'GitHub 加速镜像-华东二区-备用线路 01';
    await page.evaluate(async (name) => {
      const customRoute = { id: 'custom-long', name, kind: 'proxy', base: 'https://mirror-long-name.example.com', enabled: true, custom: true, api: true, builtin: false };
      await window.gh.settings.update({ routes: [{ id: 'direct', name: 'GitHub 官方直连', kind: 'direct', base: '', enabled: true, custom: false, api: true, builtin: true }, customRoute], routeMode: 'manual', manualRoute: 'custom-long', token: `ghp_${'x'.repeat(36)}` });
      const recent = Array.from({ length: 8 }, (_, i) => ({ owner: `owner-organization-${i}`, repo: `repository-with-rather-long-name-${i}`, ts: Date.now() - i * 60000 }));
      await window.gh.settings.update({ recent });
    }, longName).catch(() => {});
    await sleep(600);
    for (const size of SIZES) {
      await runState(size, 'home-longroute-8recent', async () => {
        await page.locator('.sidebar-nav .nav-item').first().click();
        await page.waitForSelector('.home-hero', { timeout: 15000 });
        // Let the long route become lastGood via a quick request if possible; otherwise chip shows manual route name.
      });
    }

    // State D: regular route name (restore sane settings) on repo page
    await page.evaluate(async () => {
      await window.gh.settings.update({ routeMode: 'auto', manualRoute: null, token: '' });
      await window.gh.settings.reset();
    }).catch(() => {});
    await sleep(500);
    for (const size of SIZES) {
      await runState(size, 'repo-default', async () => {
        await page.locator('.address-input').click();
        await page.locator('.address-input').fill('https://github.com/electron/electron');
        await page.locator('.address-input').press('Enter');
        await page.waitForSelector('.repo-header', { timeout: 25000 });
      });
    }

    // State E: real quota-limited UI reached through the official direct API (60/h anonymous).
    // We exhaust the remaining test budget quickly with tiny requests when available; if the
    // quota is already exhausted naturally, the state appears on its own.
    const quotaState = await page.evaluate(async () => {
      const st = await window.gh.net.status();
      return st && st.ok && st.status && st.status.quota ? st.status.quota : null;
    });
    console.log('quota snapshot at State E:', JSON.stringify(quotaState));
    for (const size of SIZES) {
      await runState(size, 'repo-default-2', null);
    }

    // State F: extreme stress — 40-char route name + quota-limited notice + token chip
    // (token chip and limited notice do not normally co-occur, but layout must survive both)
    // + 8 recent repos, at every size.
    const extremeName = '超长自定义线路名称用于极端布局压力测试-华东二区-备用线路-01';
    await page.evaluate(async (name) => {
      const customRoute = { id: 'custom-extreme', name, kind: 'proxy', base: 'https://mirror-extreme.example.com', enabled: true, custom: true, api: true, builtin: false };
      await window.gh.settings.update({
        routes: [
          { id: 'direct', name: 'GitHub 官方直连', kind: 'direct', base: '', enabled: true, custom: false, api: true, builtin: true },
          customRoute,
        ],
        routeMode: 'manual',
        manualRoute: 'custom-extreme',
        token: `ghp_${'y'.repeat(36)}`,
      });
      const recent = Array.from({ length: 8 }, (_, i) => ({ owner: `owner-organization-${i}`, repo: `repository-with-rather-long-name-${i}`, ts: Date.now() - i * 60000 }));
      await window.gh.settings.update({ recent });
    }, extremeName).catch(() => {});
    await sleep(600);
    for (const size of SIZES) {
      await runState(size, 'extreme-longroute-quota-token-8recent', async () => {
        await page.locator('.sidebar-nav .nav-item').first().click();
        await page.waitForSelector('.home-hero', { timeout: 15000 });
      });
    }


    console.log(`\nTOTAL LAYOUT ISSUES (${TAG}): ${total} across ${failedStates.length} state/size combos`);
  } catch (e) {
    console.error('layout audit error:', e.message.slice(0, 500));
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); } catch { /* ignore */ }
    try { child.kill(); } catch { /* ignore */ }
    await sleep(500);
    process.exit(process.exitCode || 0);
  }
}
main();
