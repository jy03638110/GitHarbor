// Build Windows installers with electron-builder, using the local Electron binary
// as a fallback when the download mirror is unavailable.
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const builder = require('electron-builder');

const pkg = require(path.join(root, 'package.json'));
const electronVersion = require(path.join(root, 'node_modules', 'electron', 'package.json')).version;

// electron-builder downloads Electron from GitHub by default. When a local
// node_modules/electron/dist is already present we point it at a zip built from
// that folder so the build works offline / behind restricted networks.
const cacheRoot = path.join(root, '.cache');
const OUT_DIR = process.env.GITHARBOR_OUT_DIR || 'release';
fs.mkdirSync(cacheRoot, { recursive: true });

// electron-builder downloads NSIS / 7zip / winCodeSign from GitHub releases, which
// is unreliable behind restricted networks. Default to a reachable mirror unless
// the caller explicitly configured one.
if (!process.env.ELECTRON_BUILDER_BINARIES_MIRROR) {
  process.env.ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/';
}

async function main() {
  const targets = process.argv.slice(2).length ? process.argv.slice(2) : ['nsis', 'portable'];
  const electronDist = path.join(root, 'node_modules', 'electron', 'dist');
  const config = {
    ...pkg.build,
    electronVersion,
  };
  // Tell electron-builder where to find the already-installed Electron runtime.
  if (fs.existsSync(electronDist) && process.env.GITHARBOR_DOWNLOAD_ELECTRON !== '1') {
    config.electronDist = electronDist;
  }
  config.electronDownload = {
    ...(config.electronDownload || {}),
    mirror: process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/',
    cache: process.env.ELECTRON_CACHE || cacheRoot,
  };
  console.log('[dist] electron', electronVersion, 'targets:', targets.join(', '));
  for (const target of targets) {
    // Build each target in its own fresh directory: electron-builder reuses and
    // cleans `win-unpacked` between targets, which hits EBUSY file locks on
    // Windows when two targets share one output folder in the same process.
    const stagingRoot = path.join(cacheRoot, 'dist-out', `${target}-${Date.now()}`);
    const targetConfig = {
      ...config,
      win: { ...config.win, target: [{ target, arch: ['x64'] }] },
      directories: { ...config.directories, output: stagingRoot },
    };
    if (target === 'nsis') delete targetConfig.portable;
    if (target === 'portable') { delete targetConfig.nsis; delete targetConfig.portable; }
    const artifacts = await builder.build({ targets: builder.Platform.WINDOWS.createTarget(target, builder.Arch.x64), config: targetConfig });
    const finalDir = path.join(root, OUT_DIR);
    fs.mkdirSync(finalDir, { recursive: true });
    const moved = [];
    for (const artifact of artifacts) {
      const dest = path.join(finalDir, path.basename(artifact));
      try {
        if (fs.existsSync(dest)) fs.rmSync(dest, { force: true });
        fs.renameSync(artifact, dest);
        moved.push(dest);
      } catch {
        try { fs.copyFileSync(artifact, dest); moved.push(dest); } catch { moved.push(artifact); }
      }
    }
    console.log('[dist] artifacts:', moved.join(', '));
    try { fs.rmSync(stagingRoot, { recursive: true, force: true, maxRetries: 2 }); } catch { /* locked leftovers stay in .cache */ }
  }
}

main().catch((err) => {
  console.error('[dist] failed:', err);
  process.exit(1);
});
