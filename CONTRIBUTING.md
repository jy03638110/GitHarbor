# Contributing to GitHarbor

Thanks for helping make GitHarbor better! 感谢你愿意参与改进 GitHarbor。

- [English](#english)
- [简体中文](#简体中文)

---

## English

### Ways to contribute

- **Report bugs**: open an issue with the Bug report template. Include your Windows version, app version (Settings → About), steps to reproduce and — if the app shows an error card — click **Copy diagnostics** and paste the result.
- **Suggest features**: open an issue with the Feature request template and describe the problem you want to solve.
- **Improve translations**: the UI ships with Simplified Chinese and English. Adding a language only requires one dictionary file (see below).
- **Send pull requests**: fixes, UI polish and documentation improvements are all welcome.

### Development setup

Requirements: Windows 10/11 (x64), Node.js 20+ and npm.

```bash
npm install        # installs dependencies (Electron mirror is preconfigured in .npmrc)
npm run dev        # Vite dev server + Electron with hot reload
npm test           # unit tests (node --test)
npm run build      # build the renderer into dist/
npm run dist       # build the Windows installer + portable exe into release/
```

Before opening a pull request, please run:

```bash
npm test
npm run build
node scripts/e2e-features.cjs   # offline end-to-end checks: sidebar, layout, downloads, mouse buttons
```

Network-dependent end-to-end suites (`scripts/e2e-run.cjs`, `e2e-extended.cjs`, `e2e-layout.cjs`) are optional but great to run when you touched networking, routing or layout. Keep pull requests focused; avoid mixing unrelated refactors with behaviour changes.

### Adding or improving a UI language

The renderer uses a tiny source-key i18n helper in `src/i18n.js`:

- `tr('中文原文')` returns the Chinese source string in `zh-CN` and looks up `src/locales/en.js` in `en-US`.
- Placeholders use `{name}`: `tr('已下载 {n} 个文件', { n })`.
- Dictionary values can be functions for pluralization: `'{n} 个文件': ({ n }) => (n === 1 ? '1 file' : \`${n} files\`)`.
- Never call `tr()` at module top level for text that is rendered later — compute it inside components/helpers so language switches apply immediately.

To add a new UI language (for example Japanese):

1. Add a dictionary file, e.g. `src/locales/ja.js`, translating the keys from `src/locales/en.js` and `src/locales/en/*.js` (keys are the Chinese source strings; missing keys fall back to Chinese).
2. Register it in `DICTS` and `UI_LANGUAGES` in `src/i18n.js`, and allow the new setting value in `electron/main.cjs` (`sanitizeSettings` → `language`) and the selector in `src/pages/SettingsPage.jsx`.
3. Capture a screenshot or two in the new language if you can, and mention it in the README language list.

### Project layout

| Path | Purpose |
| --- | --- |
| `electron/main.cjs` | Window, IPC, settings persistence, downloads, mouse side buttons |
| `electron/network.cjs` | Route selection, retries, caching, download engine |
| `electron/lib/` | Pure helpers (routes, errors, JSON store) covered by unit tests |
| `src/App.jsx` | App shell: titlebar, sidebar, topbar, history, quick-start guide |
| `src/pages/` | Home, Search, Repo, Files, Issues, Releases, Downloads, Settings |
| `src/downloads.js` | Shared download task and history store |
| `src/i18n.js` + `src/locales/` | Translation helper and dictionaries |
| `scripts/` | Dev launcher, packaging and Playwright/CDP end-to-end scripts |
| `tests/` | Node unit tests |

### Security & privacy

- Never paste a GitHub token into an issue, screenshot or log. Tokens are stored locally in `settings.json` and sent only to the official `api.github.com` direct route — never to mirror routes.
- If you find a security issue, please report it privately by opening a draft security advisory on GitHub rather than a public issue.

### License

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).

---

## 简体中文

### 参与方式

- **反馈问题**：使用 Bug 模板提交 Issue，尽量附上 Windows 版本、应用版本（设置 → 关于）、复现步骤；如果界面出现错误卡片，请点击「复制诊断」并粘贴诊断信息。
- **建议功能**：使用 Feature 模板说明你想解决的问题和使用场景。
- **完善翻译**：界面目前支持简体中文与 English，新增一种语言只需要增加一个词典文件（见下文）。
- **提交代码**：修复缺陷、优化界面与文档都欢迎。

### 开发环境

环境要求：Windows 10/11（x64）、Node.js 20+ 与 npm。

```bash
npm install        # 安装依赖（.npmrc 已内置 Electron 镜像）
npm run dev        # 启动 Vite 开发服务 + Electron（支持热更新）
npm test           # 运行单元测试（node --test）
npm run build      # 仅构建前端渲染层到 dist/
npm run dist       # 打包 Windows 安装版与便携版到 release/
```

提交 PR 前建议依次运行：

```bash
npm test
npm run build
node scripts/e2e-features.cjs   # 离线端到端检查：侧栏折叠、自适应布局、下载管理、鼠标侧键
```

依赖网络的端到端脚本（`scripts/e2e-run.cjs`、`e2e-extended.cjs`、`e2e-layout.cjs`）为可选项；涉及网络、线路或布局改动时建议一并运行。请保持 PR 聚焦，不要混入无关重构。

### 新增 / 改进界面语言

渲染层使用 `src/i18n.js` 提供的轻量「中文原文作 key」方案：

- `tr('中文原文')` 在 `zh-CN` 下返回中文原文，在 `en-US` 下查询 `src/locales/en.js`。
- 占位符使用 `{name}`：`tr('已下载 {n} 个文件', { n })`。
- 词典值可以是函数以处理英文单复数：`'{n} 个文件': ({ n }) => (n === 1 ? '1 file' : \`${n} files\`)`。
- 不要在模块顶层调用 `tr()` 缓存文案；请在组件或函数执行时调用，确保切换语言立即生效。

新增界面语言（例如日语）的步骤：

1. 新建词典文件，如 `src/locales/ja.js`，翻译 `src/locales/en.js` 与 `src/locales/en/*.js` 中的 key（key 即中文原文，缺失的 key 会回退显示中文）。
2. 在 `src/i18n.js` 的 `DICTS` 与 `UI_LANGUAGES` 中注册；在 `electron/main.cjs` 的 `sanitizeSettings`（`language`）与 `src/pages/SettingsPage.jsx` 的语言选择器中允许新值。
3. 如方便，请补充一张该语言的界面截图，并在 README 的语言列表中注明。

### 目录结构

| 路径 | 说明 |
| --- | --- |
| `electron/main.cjs` | 窗口、IPC、设置持久化、下载、鼠标侧键 |
| `electron/network.cjs` | 线路选择、重试、缓存、下载引擎 |
| `electron/lib/` | 纯函数模块（线路、错误、JSON 存储），含单元测试 |
| `src/App.jsx` | 应用外壳：标题栏、侧栏、顶栏、历史导航、快速上手指南 |
| `src/pages/` | 发现、搜索、仓库、文件、Issues、版本发布、下载管理、设置 |
| `src/downloads.js` | 下载任务与历史记录共享状态 |
| `src/i18n.js`、`src/locales/` | 翻译工具与词典 |
| `scripts/` | 开发启动、打包与 Playwright/CDP 端到端脚本 |
| `tests/` | Node 单元测试 |

### 安全与隐私

- 请勿把 GitHub Token 粘贴到 Issue、截图或日志中。Token 仅保存在本机 `settings.json`，只随官方 `api.github.com` 直连请求发送，绝不会发给任何镜像线路。
- 如发现安全问题，请通过 GitHub 仓库的私密安全通告（Security advisory）反馈，不要直接公开 Issue。

### 许可证

提交贡献即表示你同意以 [Apache License 2.0](LICENSE) 授权你的贡献。
