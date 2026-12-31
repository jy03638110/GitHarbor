<p align="center">
  <img src="docs/screenshots/banner-en.png" alt="GitHarbor — a fast, reliable desktop workbench for GitHub" width="100%" />
</p>

<h1 align="center">GitHarbor</h1>

<p align="center">
  <strong>A fast, reliable desktop workbench for GitHub on Windows</strong><br/>
  Repository search · Source preview · Issues / Releases browsing · In-app release downloads · Automatic route failover
</p>

<p align="center">
  <a href="README.md">简体中文</a> ·
  <a href="README.en.md">English</a> ·
  <a href="README.ja.md">日本語</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011%20x64-2f6fb5?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/Electron-37-1d2c39?style=flat-square&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-18-149eca?style=flat-square&logo=react&logoColor=white" alt="React" />
  <img src="https://img.shields.io/badge/license-Apache%202.0-2e8b62?style=flat-square" alt="License" />
  <img src="https://img.shields.io/badge/UI-English%20%7C%20%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-e89b3c?style=flat-square" alt="UI languages" />
</p>

> GitHarbor is a fully open-source, no-account, no-telemetry GitHub desktop client for Windows. Every request for repositories, source files, issues, pull requests and releases is routed through the main process, which picks the healthiest mirror route, fails over automatically when a route misbehaves, and keeps you browsing and downloading even when direct access to GitHub is unreliable.

**New here?** Jump straight to [Quick start](#quick-start), or scroll down to [Screenshots](#screenshots) to see what it looks like.

## Contents

- [Why GitHarbor](#why-githarbor)
- [Screenshots](#screenshots)
- [Features](#features)
- [Quick start](#quick-start)
- [Smart input](#smart-input)
- [Interface & interaction](#interface--interaction)
- [How the network layer stays reliable](#how-the-network-layer-stays-reliable)
- [Downloads & file management](#downloads--file-management)
- [Keyboard & mouse shortcuts](#keyboard--mouse-shortcuts)
- [Privacy & security](#privacy--security)
- [FAQ](#faq)
- [Run from source & build](#run-from-source--build)
- [Testing & verification](#testing--verification)
- [Project layout](#project-layout)
- [Contributing](#contributing)
- [License & acknowledgements](#license--acknowledgements)

## Why GitHarbor

- **Direct GitHub access keeps timing out?** GitHarbor benchmarks your routes and switches to the next one in milliseconds when a request fails. Raw files and avatars use staggered concurrent racing, so the fastest healthy response wins and the rest are cancelled immediately.
- **Tired of dozens of browser tabs?** Search, README, file tree, highlighted source, issues / pull requests, releases and release-asset downloads all live in one window.
- **Hit the anonymous API limit?** GitHarbor detects GitHub's 60 requests/hour anonymous quota, falls back to a mirror API with a clear banner, and lets you add a GitHub token to raise the limit to 5,000 requests/hour.
- **Downloads that keep failing?** Streamed in-app downloads show live progress, support cancellation, fail over between routes, and are tracked in one place.
- **Care about privacy and control?** No account, no ads, no analytics. Your token stays on your machine and is only sent on direct requests to `api.github.com`.
- **A UI that gets out of your way?** Switch between English and Simplified Chinese instantly, collapse the sidebar, enjoy a fluid layout, navigate with mouse side buttons, and follow the built-in illustrated quick-start guide.

## Screenshots

> Captured from the real application with demo data and anonymised paths. Chinese screenshots are available in [README.md](README.md).

| Discover & featured picks | Repository overview |
| --- | --- |
| ![Discover](docs/screenshots/en/home.png) | ![Repository overview](docs/screenshots/en/repo-overview.png) |
| **File tree & source preview** | **Issues** |
| ![File preview](docs/screenshots/en/files-preview.png) | ![Issues](docs/screenshots/en/issues.png) |
| **Releases & downloadable assets** | **Downloads manager** |
| ![Releases](docs/screenshots/en/releases.png) | ![Downloads manager](docs/screenshots/en/downloads.png) |
| **Quick-start guide (top-right ?)** | **English / Chinese UI switch** |
| ![Quick start](docs/screenshots/en/quick-start.png) | ![Language switch](docs/screenshots/en/language-switch.png) |

## Features

- **Discover & search**: Trending, all-time favorites and recently updated feeds; keyword search with language, minimum-stars and creation-date filters, sorting and pagination.
- **Smart input**: Paste a `github.com` link into the address bar to jump straight to a repository, issue / PR, release tag, branch or file. `owner/repo` shorthand, keyword search and in-app URLs work too.
- **Repository details**: Stars, watchers, forks, open issues, language breakdown, license, topics and clone URLs; README rendered safely (DOMPurify + syntax highlighting) with one-click code copying.
- **File browsing & preview**:
  - Complete file tree (GitHub Trees API, instant client-side filtering of up to 3,173 files) with lazy directory loading for very large repositories;
  - Highlighted source with line numbers, word wrap and copy-all; Markdown rendering; image / audio / video previews; clear notices for binary files;
  - Branch and tag switching.
- **Issues & pull requests**: Open / closed / all filters, sorting by created, updated or comments, pagination; detail view with body, comment timeline, labels, assignees, linked references and @ mentions.
- **Releases**: Version list and details, Markdown release notes, platform-grouped asset filters, and **in-app downloads** (streamed to disk with progress, cancellation and automatic route failover).
- **Downloads manager**: Search by filename, repository or path, filter by on-disk status, and see totals for records, existing files, used space and removed files. Open files, reveal them in Explorer, copy paths, remove a single record, delete a local file, clear records, or clear and delete files — with a live count badge in the sidebar.
- **Interface & languages**: Simplified Chinese and English, following the operating system by default and switchable at any time with immediate effect. Collapsible icon-rail sidebar (`Ctrl + B`), content area that fills the window with responsive card grids, a built-in illustrated quick-start guide and a first-run welcome strip.
- **Bookmarks & recently visited**: Bookmarked repositories and recent history are stored locally.
- **Routes & settings**: Four built-in routes plus custom prefix mirrors, one-click speed test, auto or manual route selection, GitHub token (60 → 5,000 requests/hour and private repository access) and a live quota indicator.
- **Desktop experience**: Frameless window, mouse side-button back / forward, `Ctrl + K` to focus search, and a portable build that keeps its data next to the executable.

## Quick start

### 1. Pick a build

| Build | File name | Best for | Notes |
| --- | --- | --- | --- |
| **Installer** (recommended) | `GitHarbor-Setup-1.0.0.exe` | Regular use on one PC | Double-click to install into your user profile; creates desktop and Start menu shortcuts and ships with an uninstaller |
| **Portable** | `GitHarbor-1.0.0-Portable.exe` | No installation, USB sticks, moving between PCs | Just double-click; data is stored in a `GitHarbor-Data/` folder next to the exe |

Download the latest build from [Releases](../../releases/latest). Requirements: **Windows 10 / 11 (x64)**. No Node.js or runtime needs to be installed.

> **Blocked by Windows SmartScreen on first launch?**  
> GitHarbor is a community open-source project without a paid Windows code-signing certificate, so Windows may show "Windows protected your PC". Click **More info → Run anyway**. If your browser warns that the file isn't commonly downloaded, choose **Keep**. You can always audit the source and build it yourself — see [Run from source & build](#run-from-source--build).

### 2. Three steps to get going

1. **Open "Quick start"**: click the **?** button in the top-right corner (or the button in the first-run welcome strip). It takes a minute and covers pasting links, browsing a repository, downloading files and shortcuts.
2. **Paste a link or search**: type `https://github.com/electron/electron` into the top address bar and press Enter, or click one of the example links in Quick start. `owner/repo` and keywords work as well.
3. **Download and manage releases**: open any repository's **Releases** tab and click **Download** next to an asset. Files are saved to `Downloads/GitHarbor`, and you can open, reveal or clean them up later from **Downloads** in the sidebar.

> Suggested first run: **Discover → open a featured repository → check the Files tab → download a small asset from Releases → open it from Downloads**.

## Smart input

The address bar recognises all of the following and opens the matching view directly:

| Input | Opens |
| --- | --- |
| `https://github.com/electron/electron` or `electron/electron` | Repository overview |
| `https://github.com/electron/electron/issues` | Issues list |
| `https://github.com/electron/electron/issues/12345` or `/pull/12345` | Issue / pull request detail |
| `https://github.com/electron/electron/releases` | Releases list |
| `https://github.com/electron/electron/releases/tag/v45.8.3` | Specific release |
| `https://github.com/electron/electron/blob/main/package.json` | Source file preview |
| `https://github.com/electron/electron/tree/main/lib` | Directory browser |
| `rust web framework` | Repository keyword search |
| `githarbor://settings` / `githarbor://downloads` | Routes & Settings / Downloads |

- GitHub links prefixed with `gh-proxy.com/` or `ghproxy.net/` are unwrapped and recognised automatically.
- You can paste `github.com` links returned by mirror sites as-is.

## Interface & interaction

- **Bilingual UI**: "Follow system" by default. Switch between **简体中文** and **English** under **Routes & Settings → Browsing preferences → Interface language**; every page, dialog, error message and relative timestamp updates instantly and the choice is persisted. Copy uses Chinese source strings as dictionary keys, so adding a language only means adding one dictionary file — see [CONTRIBUTING.md](CONTRIBUTING.md).

- **Collapsible sidebar**: click the button at the top of the sidebar or press `Ctrl + B` to collapse it into a 64px icon rail that keeps tooltips and count dots; click again to expand. The freed width goes straight to the content area, and the state is remembered.

  <img src="docs/screenshots/en/sidebar-collapsed.png" alt="Sidebar collapsed into an icon rail" width="720" />

- **Fluid content width**: pages fill the window and repository / search card grids add or drop columns automatically (about 2 columns at 980px, 4–5 on wide monitors). No fixed 1180px cap.
- **Mouse side buttons**: X1 (back) and X2 (forward) mirror `Alt + ← / →`. The two event channels are de-duplicated so one click never skips two history entries.
- **Onboarding**: a welcome strip appears on first launch with a **Quick start** button; reopen the illustrated three-step guide with example links anytime via the **?** button, or choose "Don't show this hint again".

## How the network layer stays reliable

| Scenario | What GitHarbor does |
| --- | --- |
| Direct GitHub access is slow or reset | Picks candidate routes by resource type and falls back in order on failure; raw files and avatars use **staggered concurrent racing** (fastest healthy response wins, the rest are cancelled) |
| Official API anonymous rate limit (60/hour) | Detects `x-ratelimit-remaining: 0`, switches to the mirror API (`gh-proxy.com/https://api.github.com/...`) and shows a clear quota notice with reset countdown; with a token, direct access is preferred |
| Mirror returns an HTML error page or hangs | Validates content type and body, treats invalid responses as route failures and switches; each route has its own timeout (API 5–9s / raw 8s / avatars 5.5s) |
| Offline, timeouts, 404, 401, 5xx | Unified error classification (`OFFLINE / TIMEOUT / NETWORK / RATE_LIMITED / NOT_FOUND / UNAUTHORIZED / FORBIDDEN / SERVER_ERROR / INVALID_RESPONSE / TOO_LARGE`, …) explaining **what happened, what to do, and every route attempt**, with one-click diagnostics copy |
| Repeated browsing | In-memory snapshot cache in the main process, single-flight request merging, silent background refresh, ETag conditional requests on direct GitHub API calls (304 costs no quota), API snapshots persisted to disk so recent content opens instantly, disk-cached avatars for offline viewing |
| Private repositories | The token is sent only on **direct official** requests (`Authorization: Bearer`) and never to any mirror |

## Downloads & file management

- Release assets are streamed directly to disk in the app, saved by default under the system Downloads folder in `GitHarbor/` (`C:\Users\<you>\Downloads\GitHarbor` on Windows).
- Existing files are never overwritten — a timestamp suffix is appended. Cancelled or failed downloads clean up their `.part` temporary files.
- The **Downloads** page offers:
  - **Overview**: record count, files still on disk, disk usage, removed files and the current save location;
  - **Search & filters**: search by file name, repository, release tag or path; filter by on-disk / file missing;
  - **Per-row actions**: open the file, show it in Explorer, copy its path, remove the record (keeps the file), delete the local file (removes both; asks for confirmation);
  - **Bulk actions**: clear records (keeps files) or clear and delete local files (asks for confirmation);
  - **Live status**: returning from Explorer refreshes whether files still exist, and newly finished downloads appear in the list and sidebar badge immediately.
- When deleting local files, the main process only ever touches paths recorded in its own download history and quietly skips files you already moved away.

## Keyboard & mouse shortcuts

| Action | Shortcut / mouse |
| --- | --- |
| Focus search | `Ctrl + K` |
| Focus address bar | `Ctrl + L` |
| Collapse / expand sidebar | `Ctrl + B` |
| Reload current page | `F5` / `Ctrl + R` |
| Back / forward | `Alt + ←` / `Alt + →`, or mouse side buttons |
| Fullscreen | `F11` |
| Close dialog / leave address bar | `Esc` |

## Privacy & security

- **No account, no telemetry, no ads**: the app collects no usage data and bundles no analytics or crash-reporting SDK. All traffic is sent directly by the main process to GitHub or the mirror routes you enable.
- **Your token stays local**: a GitHub token is stored only in `settings.json` in your local user-data folder (never uploaded or synced — avoid keeping it on shared computers, and clear it in Settings when done). It is sent only to `api.github.com` on direct requests; **no mirror ever receives it**.
- **No token needed for public repositories**: anonymous access covers public content (60 requests/hour direct). Add a token for a higher quota or private repositories (select the `repo` scope for private access).
- **Diagnostics contain no secrets**: "Copy diagnostics" includes the error type, message, route attempts and timestamp — never your token.
- **Open and auditable**: all code is licensed under Apache-2.0. Audit it, or build it yourself following [Run from source & build](#run-from-source--build).

## FAQ

<details>
<summary><strong>Windows says "Windows protected your PC" when I open the app.</strong></summary>

That is SmartScreen's standard warning for unsigned executables. GitHarbor does not have a commercial code-signing certificate; click **More info → Run anyway** to launch it. If your browser warns that the download isn't common, choose **Keep**. The full source is public so you can audit and build it yourself.
</details>

<details>
<summary><strong>The home feed fails to load, spins forever, or says it can't reach GitHub.</strong></summary>

1. Make sure your computer is online (Wi-Fi / Ethernet / system proxy / VPN).
2. Open **Routes & Settings** in the sidebar, click **Speed test all** to check route latency, keep at least one route enabled, or switch to **Lock a route manually** and pick a working one.
3. If you use a proxy or a restricted network, try toggling the system proxy and testing again; you can also add a custom prefix mirror (e.g. `https://your-mirror.example.com`) in Settings.
4. Click **Copy diagnostics** on the error card to see every route attempt — attaching it to a bug report helps a lot.
</details>

<details>
<summary><strong>What does "Official API anonymous quota exhausted" mean?</strong></summary>

GitHub limits unauthenticated API requests to 60 per hour. When that runs out, GitHarbor automatically switches to the mirror API route (a banner appears at the top) and browsing continues. To restore the official quota, add a GitHub token under **Routes & Settings** to raise it to 5,000 requests/hour.
</details>

<details>
<summary><strong>How do I create and configure a GitHub token?</strong></summary>

On GitHub open **Settings → Developer settings → Personal access tokens** and create a token: no scopes are required for read-only public access (just copy it after creation); select `repo` if you need private repositories. Paste it into **Routes & Settings → GitHub Token** and save. The token stays on your machine and is only sent on direct requests.
</details>

<details>
<summary><strong>Downloads are slow or fail — what can I do?</strong></summary>

Downloads automatically use the available routes and fail over on errors. For large files, retry on a stable connection, or use "Download in browser" / copy the direct link and use a resumable download tool. Cancelling a download leaves no partial files behind.
</details>

<details>
<summary><strong>Where are downloaded files stored, and how do I delete them completely?</strong></summary>

By default in `Downloads/GitHarbor` (shown at the top of the Downloads page with a one-click "Open downloads folder" button). From **Downloads**:
- **Remove record**: deletes the in-app record only; the file stays on disk;
- **Delete local file**: deletes both file and record (irreversible, asks for confirmation);
- **Clear records / Clear & delete files**: bulk actions for all records.
</details>

<details>
<summary><strong>How do I switch the interface to Chinese (or back to English)?</strong></summary>

Open **Routes & Settings → Browsing preferences → Interface language** and choose `简体中文` or `English`; the change applies instantly. "Follow system" picks Simplified Chinese or English based on your Windows display language. The preference is stored locally and survives restarts.
</details>

<details>
<summary><strong>Where is app data stored? How do I back up, reset or uninstall?</strong></summary>

- **Installer build**: `%APPDATA%\GitHarbor\` (`settings.json`, `downloads.json`, API snapshots `api-cache.json`, avatar cache `cache/avatars/`).
- **Portable build**: `GitHarbor-Data/` next to the exe — copy the folder to migrate.
- **Restore defaults**: available under **Routes & Settings → About**; resets routes and browsing preferences while keeping your token, bookmarks and download records.
- **Uninstall**: use Windows Settings → Apps or the Start menu uninstaller; remove the data folder above for a complete cleanup. For the portable build, simply delete the exe and the `GitHarbor-Data/` folder.
</details>

<details>
<summary><strong>Is there auto-update? Does it support macOS / Linux?</strong></summary>

Auto-update is not built in yet — download the new installer and install over the old version (your data is preserved). Only Windows 10 / 11 x64 is currently packaged and tested; macOS / Linux support is untested and community contributions are welcome.
</details>

<details>
<summary><strong>Why should I be careful with custom mirror routes?</strong></summary>

A custom mirror sees the GitHub API paths and public page content you request, but it **never** receives your token. Only add mirrors you trust; when in doubt, stick to the built-in routes.
</details>

## Run from source & build

Requirements: Windows 10 / 11 (x64), Node.js 20 or newer, npm.

```bash
npm install          # install dependencies (.npmrc already points Electron at a friendly mirror)
npm run dev          # start the Vite dev server + Electron with hot reload
npm test             # run unit tests (error classification, route building, network engine)
npm run build        # build the renderer only (dist/)
npm run dist         # build the renderer and package the Windows installer + portable exe into release/
```

Packaging notes:

- `scripts/dist.mjs` prefers the local `node_modules/electron/dist` so Electron is not downloaded again; NSIS / 7zip binaries use the `npmmirror.com` mirror by default (override with `ELECTRON_BUILDER_BINARIES_MIRROR`).
- Use `GITHARBOR_OUT_DIR` to choose the output folder; `node scripts/dist.mjs nsis` or `node scripts/dist.mjs portable` builds a single target. Each target is built in its own temporary folder under `.cache/dist-out/` and the final artifacts are moved into the output folder, avoiding Windows file-lock conflicts when building both targets in one run.
- After packaging, run `node scripts/e2e-packaged.cjs` or `node scripts/e2e-portable.cjs` for standalone smoke tests.

For development conventions, a directory guide and step-by-step instructions to add a UI language, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Testing & verification

| Command | What it covers |
| --- | --- |
| `npm test` | 34 unit tests: error classification and copy, route URL building / token isolation, route candidates and fallback, rate limits and quota reset, cache / single-flight / background refresh / ETag 304, avatar disk cache, streamed downloads and partial-file cleanup, cancellation semantics |
| `node scripts/e2e-run.cjs full` | End-to-end against the real Electron app: home feeds, smart input, README, file tree and code preview, issues list and detail, releases, settings and speed test, 404 error state, keyword search, zero console errors |
| `node scripts/e2e-extended.cjs` | Extended E2E: release deep links, **real release asset download with byte-for-byte verification**, bookmarks, custom route validation / add / remove, all-routes-disabled warning and recovery, back / forward |
| `node scripts/e2e-features.cjs` | Offline feature suite: sidebar collapse / expand and persistence, fluid content width at multiple sizes, downloads manager search / filters / delete file / clear, mouse side-button navigation and duplicate-event de-duplication, **English / Chinese UI switching and persistence** |
| `node scripts/e2e-layout.cjs` | Multi-size layout audit (980×640 to 1440×900): default, long route name, 8 recent repos, quota-limited and extreme stress — 25 state/size combinations checking for clipped text, unexpected wrapping or overflow in the sidebar footer and topbar |
| `node scripts/capture-docs.cjs` | Regenerates the localized README screenshots and hero banners from the real app (needs network and a built `dist/`) |
| `node scripts/e2e-packaged.cjs` | Standalone smoke test of the packaged `win-unpacked/GitHarbor.exe` (9 checks) |
| `node scripts/e2e-portable.cjs` | Launches the portable exe and verifies the portable data folder is created |

README screenshots live in `docs/screenshots/` (`zh/`, `en/` plus banners); ad-hoc E2E run screenshots are written to `docs/shots/`.

## Project layout

```text
electron/                Main process
  main.cjs               Window, IPC, settings persistence, downloads, mouse side buttons
  network.cjs            Route scheduling, racing / fallback, cache, avatars, download engine
  preload.cjs            Context bridge (strict allow-list API only)
  lib/routes.cjs         Route definitions, URL builders, smart-input parser (pure, unit-tested)
  lib/errors.cjs         Error classification and Chinese copy (pure, unit-tested)
  lib/store.cjs          Atomic JSON store
src/                     Renderer (React)
  App.jsx                Shell: titlebar, collapsible sidebar, topbar, history, quick-start guide
  api.js                 Renderer API client, abort tokens, avatar queue
  downloads.js           Shared download task and history store
  i18n.js                Tiny i18n helper (Chinese source strings as keys, instant switching)
  locales/               English dictionaries (en.js and per-area en/*.js)
  pages/                 Home / Search / Repo / Files / Issues / Releases / Downloads / Settings
  components/            Avatar / ErrorState / Markdown / Modal / brand
  shared/                Formatting, error localization, language colors, URL helpers, safe Markdown
scripts/                 Icon generation, dev launcher, packaging, docs capture and E2E scripts
tests/                   Unit tests (node --test)
docs/screenshots/        README screenshots (zh/ en/ and banners)
docs/shots/              E2E run screenshots
.github/                 Issue and pull request templates
```

## Contributing

Contributions of every kind are welcome: bug reports, feature ideas, copy and translation improvements, documentation, or code.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) first (setup, test commands, how to add a language, project conventions).
- Open issues with the [issue templates](../../issues/new/choose) and include your Windows version, app version and — if available — the diagnostics copied from the error card.
- **No code required**: improving translations, adding screenshots, sharing UX feedback and fixing typos in the docs are all valuable.
- If GitHarbor helps you, consider giving it a Star so more people who need reliable GitHub access can find it.

## License & acknowledgements

- Released under the [Apache License 2.0](LICENSE). Copyright © 2026 GitHarbor contributors.
- Thanks to the open-source projects that make this possible: Electron, React, Vite, lucide-react, marked, DOMPurify, highlight.js and Fontsource (Manrope / JetBrains Mono).
- GitHarbor is an independent open-source project and is not affiliated with GitHub, Inc. GitHub is a trademark of GitHub, Inc.
