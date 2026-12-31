<p align="center">
  <img src="docs/screenshots/banner-zh.png" alt="GitHarbor — 稳定、快速访问 GitHub 的桌面工作台" width="100%" />
</p>

<h1 align="center">GitHarbor</h1>

<p align="center">
  <strong>稳定、快速访问 GitHub 的 Windows 桌面工作台</strong><br/>
  仓库搜索 · 源码预览 · Issues / Releases 浏览 · 应用内发布包下载 · 多线路自动选线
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
  <img src="https://img.shields.io/badge/UI-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87%20%7C%20English-e89b3c?style=flat-square" alt="UI languages" />
</p>

> GitHarbor 是一个完全开源、无账号、无遥测的 GitHub 桌面客户端。它把仓库、源码、Issues、Pull Requests 与 Releases 的访问统一交给主进程处理，内置多条访问线路并按健康度自动选线、失败自动回退——即使 GitHub 直连不稳定，也能顺畅浏览与下载。

**第一次使用？** 直接看 [30 秒上手](#30-秒上手)；想先看看长什么样，往下滑到 [界面预览](#界面预览)。

## 目录

- [为什么是 GitHarbor](#为什么是-githarbor)
- [界面预览](#界面预览)
- [核心功能](#核心功能)
- [30 秒上手](#30-秒上手)
- [智能输入](#智能输入)
- [界面与交互](#界面与交互)
- [网络稳定性设计](#网络稳定性设计)
- [下载与文件管理](#下载与文件管理)
- [快捷键](#快捷键)
- [隐私与安全](#隐私与安全)
- [常见问题](#常见问题)
- [从源码运行与构建](#从源码运行与构建)
- [测试与验证](#测试与验证)
- [项目结构](#项目结构)
- [参与贡献](#参与贡献)
- [许可证与致谢](#许可证与致谢)

## 为什么是 GitHarbor

- **GitHub 直连不稳定？** 自动测速并选择可用线路，失败时在毫秒级切换下一条；原始文件与头像采用错峰并发竞速，最快响应获胜。
- **不想开一堆浏览器标签页？** 搜索、README、文件树、源码高亮、Issues / PR、Releases 与发布包下载都在一个窗口里完成。
- **匿名 API 额度不够用？** 检测官方 60 次/小时的匿名限流，用尽后自动切换镜像 API 并清晰提示；配置 GitHub Token 可提升到 5,000 次/小时。
- **下载发布包总中断？** 应用内流式下载，实时进度、可取消、失败自动换线路，历史记录集中管理。
- **在意隐私与可控？** 无账号、无广告、无统计上报；Token 只保存在本机，且只随官方直连请求发送。
- **界面顺手、看得懂？** 支持简体中文与 English 即时切换、可折叠侧边栏、自适应宽度布局、鼠标侧键前进 / 后退，以及内置的图文「快速上手」指南。

## 界面预览

> 以下截图由真实应用截取，演示数据与路径仅作展示。English screenshots are available in [README.en.md](README.en.md).

| 发现与精选 | 仓库概览 |
| --- | --- |
| ![发现页](docs/screenshots/zh/home.png) | ![仓库概览](docs/screenshots/zh/repo-overview.png) |
| **文件树与源码预览** | **Issues 列表** |
| ![文件预览](docs/screenshots/zh/files-preview.png) | ![Issues](docs/screenshots/zh/issues.png) |
| **版本发布与发布资源** | **下载管理** |
| ![版本发布](docs/screenshots/zh/releases.png) | ![下载管理](docs/screenshots/zh/downloads.png) |
| **快速上手指南（右上角 ?）** | **中英文界面切换** |
| ![快速上手](docs/screenshots/zh/quick-start.png) | ![语言切换](docs/screenshots/zh/language-switch.png) |

## 核心功能

- **发现与搜索**：近期热门 / 经典高星 / 最近更新三类榜单；关键词搜索，支持语言、最低星标、创建时间筛选，排序与分页。
- **智能输入**：顶部地址栏粘贴 `github.com` 链接即可直达仓库、Issue / PR、Release 标签、分支或文件；也支持 `owner/repo` 简写、关键词搜索与应用内地址。
- **仓库详情**：星标 / 关注 / 分叉 / 开放问题等指标、语言占比、许可证、Topics、克隆地址；README 安全渲染（DOMPurify + 代码高亮），代码块可一键复制。
- **文件浏览与预览**：
  - 完整文件树（GitHub Trees API，最多 3,173 个文件本地即时筛选），大仓库自动切换按目录懒加载；
  - 源码语法高亮、行号、自动换行、复制全文；Markdown 渲染；图片 / 音频 / 视频预览；二进制文件清晰提示；
  - 支持切换分支与标签。
- **Issues 与 Pull Requests**：开启中 / 已关闭 / 全部筛选，按创建时间 / 更新时间 / 评论数排序与分页；详情页含正文、评论时间线、标签、指派人、关联引用与 @ 提及。
- **版本发布**：版本列表与详情、更新日志 Markdown、资源按平台分类筛选；**应用内直接下载发布包**（流式写盘 + 进度 + 取消 + 自动切换线路）。
- **下载管理**：集中管理历史下载文件，支持按文件名 / 仓库 / 路径搜索与按本地文件状态筛选；可打开文件、定位所在文件夹、复制路径、移除单条记录、删除本地文件、清空记录或清空并删除本地文件，侧边栏同步显示记录数量。
- **界面与多语言**：简体中文 / English，默认跟随系统语言，可在设置中随时切换并立即生效；侧边栏可折叠为图标栏（`Ctrl + B`），内容区随可视宽度自适应铺满、卡片网格自动增减列数；内置图文「快速上手」与首次启动欢迎条。
- **收藏与最近访问**：收藏仓库、最近访问自动记录，均持久化在本机。
- **线路与设置**：4 条内置线路 + 自定义前缀式镜像、一键测速、自动选线 / 手动锁定、GitHub Token（官方额度 60 → 5,000 次/小时，可访问私有仓库）、官方额度实时展示。
- **桌面体验**：无边框窗口、鼠标侧键控制前进 / 后退、`Ctrl + K` 聚焦搜索、便携版数据随程序存放，双击即用。

## 30 秒上手

### 1. 选择一种运行方式

| 版本 | 文件名 | 适合谁 | 说明 |
| --- | --- | --- | --- |
| **安装版**（推荐） | `GitHarbor-Setup-1.0.0.exe` | 长期在固定电脑上使用 | 双击安装，默认装到当前用户目录；自动创建桌面与开始菜单快捷方式，自带卸载程序 |
| **便携版** | `GitHarbor-1.0.0-Portable.exe` | 想免安装、放 U 盘或随时带走 | 双击直接运行；数据保存在 exe 同目录的 `GitHarbor-Data/` 中 |

前往 [Releases](../../releases/latest) 下载最新版本。系统要求：**Windows 10 / 11（x64）**，无需安装 Node.js 或任何运行库。

> **首次打开被 Windows SmartScreen 拦截？**  
> 本项目是个人开源项目，未购买 Windows 代码签名证书，因此系统可能提示「Windows 已保护你的电脑」。点击 **更多信息 → 仍要运行** 即可；如果浏览器下载时提示文件不常见，请选择 **保留**。你也可以完全信任源码，按 [从源码运行与构建](#从源码运行与构建) 自行打包。

### 2. 三步开始使用

1. **打开「快速上手」**：点击右上角的 **?** 按钮（或首次启动时顶部欢迎条中的「快速上手」），一分钟了解粘贴链接、浏览仓库、下载文件与快捷键。
2. **粘贴链接或搜索**：在顶部地址栏输入 `https://github.com/electron/electron` 回车，或直接点击「快速上手」里的示例链接；也可以输入 `owner/repo` 或关键词搜索。
3. **下载并管理发布包**：进入任意仓库的「版本发布」标签页，点击资源右侧的「下载」，文件会保存到 `下载/GitHarbor`；之后在左侧「下载管理」中随时打开、定位文件夹或清理。

> 推荐第一次使用的体验路径：**发现页 → 点开一个精选仓库 → 切到「文件」看源码 → 切到「版本发布」下载一个小文件 → 到「下载管理」打开它**。

## 智能输入

地址栏会识别以下输入并直接打开对应视图，无需手动拼接 URL：

| 输入内容 | 打开位置 |
| --- | --- |
| `https://github.com/electron/electron` 或 `electron/electron` | 仓库概览 |
| `https://github.com/electron/electron/issues` | Issues 列表 |
| `https://github.com/electron/electron/issues/12345` 或 `/pull/12345` | Issue / Pull Request 详情 |
| `https://github.com/electron/electron/releases` | 版本发布列表 |
| `https://github.com/electron/electron/releases/tag/v45.8.3` | 指定版本详情 |
| `https://github.com/electron/electron/blob/main/package.json` | 源码文件预览 |
| `https://github.com/electron/electron/tree/main/lib` | 目录浏览 |
| `rust web framework` | 关键词搜索仓库 |
| `githarbor://settings` / `githarbor://downloads` | 线路与设置 / 下载管理 |

- 带 `gh-proxy.com/` 或 `ghproxy.net/` 前缀的 GitHub 链接也会自动还原识别。
- 也可以把镜像站返回的 `github.com` 链接原样粘贴进来。

## 界面与交互

- **多语言界面**：默认「跟随系统」，在 **线路与设置 → 浏览偏好 → 界面语言** 中可切换 **简体中文 / English**，所有页面、弹窗、错误提示与时间文案立即更新并持久化。界面文案采用「中文原文即 key」方案，新增语言只需增加一个词典文件，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。
- **侧边栏折叠 / 展开**：点击侧边栏右上角按钮或按 `Ctrl + B`，可折叠为 64px 图标栏并保留悬停提示与数量圆点；再次点击即可展开，内容区会立即利用释放出的宽度。折叠状态会被记住。

  <img src="docs/screenshots/zh/sidebar-collapsed.png" alt="折叠侧边栏后的界面" width="720" />

- **内容区宽度自适应**：页面宽度随窗口自动铺满，仓库 / 搜索卡片网格自动增减列数（980px 窗口约 2 列，宽屏可达 4–5 列），不再有固定 1180px 上限。
- **鼠标侧键前进 / 后退**：鼠标的侧向键（后退 X1 / 前进 X2）与 `Alt + ← / →` 等效；两个事件通道会去重，不会一次跳两步。
- **新用户引导**：首次启动时顶部会显示欢迎条，点击「快速上手」打开三步图文指南与示例链接；随时可以点击右上角 **?** 再次打开，或选择「不再显示这一提示」。

## 网络稳定性设计

| 场景 | 处理方式 |
| --- | --- |
| GitHub 官方直连慢或被重置 | 按资源类型自动选择候选线路，失败即顺序回退；原始文件 / 头像采用**错峰并发竞速**（最快可用响应获胜，其余立即取消） |
| 官方 API 匿名限流（60 次/小时） | 检测 `x-ratelimit-remaining: 0`，自动切换镜像 API（`gh-proxy.com/https://api.github.com/...`），并展示清晰的额度提示与重置倒计时；配置 Token 后优先官方直连 |
| 镜像返回 HTML 错误页 / 挂起 | 内容类型与正文校验，异常响应视为线路失败并切换；每条线路独立超时（API 5~9s / 原始文件 8s / 头像 5.5s） |
| 网络断开、超时、404、401、5xx | 统一错误分类（`OFFLINE / TIMEOUT / NETWORK / RATE_LIMITED / NOT_FOUND / UNAUTHORIZED / FORBIDDEN / SERVER_ERROR / INVALID_RESPONSE / TOO_LARGE`…），给出**发生了什么 + 怎么办 + 每条线路的尝试记录**，支持一键复制诊断信息 |
| 重复浏览 | 主进程内存快照缓存 + 单飞合并（并发同请求只发一次）+ 后台静默刷新；官方直连带 ETag 条件请求（304 不消耗额度）；API 快照落盘，启动秒开上次内容；头像缓存在磁盘，离线也能显示 |
| 私有仓库 | Token 仅随 **官方直连** 请求发送（`Authorization: Bearer`），绝不发送给任何加速镜像 |

## 下载与文件管理

- 发布资源在应用内直接流式写盘，默认保存到系统「下载」目录下的 `GitHarbor/` 文件夹（Windows 通常为 `C:\Users\<你>\Downloads\GitHarbor`）。
- 同名文件不会覆盖，会自动追加时间后缀；取消或失败时会清理未完成的 `.part` 临时文件。
- 「下载管理」页面提供：
  - **总览**：下载记录数、本地仍存在数量、占用空间、已被移除数量，以及默认保存位置；
  - **搜索与筛选**：按文件名 / 仓库 / 版本标签 / 路径搜索，按「本地存在 / 文件已移除」筛选；
  - **单条操作**：打开文件、在文件夹中显示、复制文件路径、移除记录（保留本地文件）、删除本地文件（同时移除记录，需二次确认）；
  - **批量操作**：清空记录（保留本地文件）或清空并删除本地文件（需二次确认）；
  - **状态同步**：从资源管理器返回窗口时自动刷新本地文件是否仍存在；新完成的下载会即时出现在列表与侧边栏计数中。
- 删除本地文件时，主进程只会删除自己下载记录中登记过的文件路径，并逐个忽略已被手动移走的文件。

## 快捷键

| 操作 | 快捷键 / 鼠标 |
| --- | --- |
| 聚焦搜索 | `Ctrl + K` |
| 聚焦地址栏 | `Ctrl + L` |
| 折叠 / 展开侧边栏 | `Ctrl + B` |
| 重新加载当前页面 | `F5` / `Ctrl + R` |
| 后退 / 前进 | `Alt + ←` / `Alt + →`，或鼠标侧键 |
| 全屏 | `F11` |
| 关闭对话框 / 退出地址栏 | `Esc` |

## 隐私与安全

- **无账号、无遥测、无广告**：应用不收集任何使用数据，也不包含统计或崩溃上报 SDK。所有业务请求都由主进程直接发往 GitHub 官方地址或你启用的镜像线路。
- **Token 只在本机**：GitHub Token 仅保存在本机用户数据目录的 `settings.json` 中（未上传、未同步，请勿在共享电脑上长期保留，使用后可在设置中清除）。Token 只会随官方 `api.github.com` 直连请求发送，**任何加速镜像都不会收到 Token**。
- **公开仓库无需 Token**：匿名访问即可浏览公开内容（官方直连 60 次/小时）；需要更高额度或访问私有仓库时再配置 Token（私有仓库需勾选 `repo` 权限）。
- **诊断信息不含敏感数据**：错误卡片的「复制诊断」只包含错误类型、说明、线路尝试记录与时间，不包含 Token。
- **开源可审计**：全部代码以 Apache-2.0 许可开源，欢迎审查，也欢迎按 [从源码运行与构建](#从源码运行与构建) 自行打包。

## 常见问题

<details>
<summary><strong>打开时提示「Windows 已保护你的电脑」怎么办？</strong></summary>

这是 Windows SmartScreen 对未签名程序的常规提示。本项目没有购买商业代码签名证书，点击 **更多信息 → 仍要运行** 即可正常启动。若浏览器下载时提示文件不常见，请选择 **保留**。完整源码公开，可自行审计与构建。
</details>

<details>
<summary><strong>首页加载失败、一直转圈或提示无法连接 GitHub？</strong></summary>

1. 先确认电脑能正常上网（Wi-Fi / 网线 / 系统代理 / VPN）。
2. 打开左侧 **线路与设置**，点击 **一键测速** 查看各线路延迟，保留至少一条启用的线路；也可以切到 **手动锁定线路** 指定可用线路。
3. 如果使用代理或特殊网络环境，尝试关闭 / 开启系统代理后再测速；仍不稳定时可以在设置中添加自定义前缀式镜像（例如 `https://your-mirror.example.com`）。
4. 点击错误卡片上的 **复制诊断** 可以查看每条线路的尝试记录；反馈 Issue 时附上它有助于快速定位。
</details>

<details>
<summary><strong>提示「官方直连 API 匿名额度已用完」是什么意思？</strong></summary>

GitHub 官方 API 对未登录请求限制为每小时 60 次。额度用尽后，GitHarbor 会自动切换到镜像 API 线路（界面顶部会显示提示），浏览仍可继续。想恢复官方直连额度，可以在 **线路与设置** 中配置 GitHub Token，额度会提升至 5,000 次/小时。
</details>

<details>
<summary><strong>如何创建并配置 GitHub Token？</strong></summary>

在 GitHub 打开 **Settings → Developer settings → Personal access tokens** 创建一个 Token：只读访问公开仓库时无需勾选任何权限（创建后直接复制）；需要访问私有仓库时勾选 `repo`。回到 GitHarbor 的 **线路与设置 → GitHub Token** 粘贴并保存即可。Token 只保存在本机，并且只随官方直连请求发送。
</details>

<details>
<summary><strong>下载很慢或失败怎么办？</strong></summary>

下载会自动按可用线路传输并在失败时切换其他线路。大文件建议保持网络稳定后重试，或点击资源右侧的「在浏览器中下载」/ 复制直链使用支持断点续传的下载工具。取消下载不会留下半成品文件。
</details>

<details>
<summary><strong>下载的文件保存在哪里？如何彻底删除？</strong></summary>

默认保存在 `下载/GitHarbor`（可在「下载管理」顶部查看并一键打开）。在「下载管理」中：
- **移除下载记录**：只删除应用内记录，本地文件保留；
- **删除本地文件**：同时删除文件与记录（不可撤销，需要确认）；
- **清空记录 / 清空并删除文件**：批量处理全部记录。
</details>

<details>
<summary><strong>如何切换成英文界面？</strong></summary>

打开 **线路与设置 → 浏览偏好 → 界面语言**，选择 `English` 即可立即切换；选择「跟随系统」会根据 Windows 显示语言自动选择简体中文或 English。语言偏好保存在本机，重启后保持。
</details>

<details>
<summary><strong>应用数据保存在哪里？如何备份、重置或卸载？</strong></summary>

- **安装版**：`%APPDATA%\GitHarbor\`（设置 `settings.json`、下载记录 `downloads.json`、接口快照 `api-cache.json`、头像缓存 `cache/avatars/`）。
- **便携版**：exe 同目录的 `GitHarbor-Data/`，整个文件夹拷走即可迁移。
- **恢复默认设置**：在「线路与设置 → 关于」中恢复，会重置线路与浏览偏好，但保留 Token、收藏与下载记录。
- **卸载**：安装版通过「设置 → 应用」或开始菜单卸载；如需彻底清除数据，再手动删除上述数据目录即可。便携版直接删除 exe 与 `GitHarbor-Data/` 文件夹。
</details>

<details>
<summary><strong>有自动更新吗？支持 macOS / Linux 吗？</strong></summary>

当前版本暂未内置自动更新，发布新版本后重新下载安装包覆盖安装即可（用户数据会保留）。目前仅提供并测试了 Windows 10 / 11 x64 版本；macOS / Linux 尚未打包与验证，欢迎社区贡献。
</details>

<details>
<summary><strong>为什么选择「自定义镜像线路」时要谨慎？</strong></summary>

自定义镜像会经手你请求的 GitHub API 路径与公开页面内容，但**不会**收到你的 Token。请只添加你信任的镜像地址；不确定时使用内置线路即可。
</details>

## 从源码运行与构建

环境要求：Windows 10 / 11（x64）、Node.js 20 或更高版本、npm。

```bash
npm install          # 安装依赖（.npmrc 已配置 Electron 镜像，国内网络更友好）
npm run dev          # 启动 Vite 开发服务 + Electron，支持热更新
npm test             # 运行核心逻辑单元测试（错误分类、线路构造、网络引擎）
npm run build        # 仅构建前端渲染层（dist/）
npm run dist         # 构建前端 + 打包 Windows 安装版与便携版到 release/
```

打包说明：

- `scripts/dist.mjs` 优先使用本机 `node_modules/electron/dist`，无需重复下载 Electron；NSIS / 7zip 等打包工具默认走 `npmmirror.com` 镜像（可用 `ELECTRON_BUILDER_BINARIES_MIRROR` 覆盖）。
- 可用 `GITHARBOR_OUT_DIR` 指定输出目录；`node scripts/dist.mjs nsis` 或 `node scripts/dist.mjs portable` 可只打一种。每个目标都会先构建到 `.cache/dist-out/` 下的独立临时目录，再把最终产物移动到输出目录，避免 Windows 下连续打包时的文件占用冲突。
- 打包后可用 `node scripts/e2e-packaged.cjs`、`node scripts/e2e-portable.cjs` 做独立启动冒烟测试。

更详细的开发约定、目录说明与「如何新增界面语言」请见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 测试与验证

| 命令 | 覆盖内容 |
| --- | --- |
| `npm test` | 34 个单元测试：错误分类与提示文案、线路 URL 构造 / Token 隔离、线路候选与回退、限流与额度重置、缓存 / 单飞 / 后台刷新 / ETag 304、头像磁盘缓存、流式下载与断点清理、取消语义 |
| `node scripts/e2e-run.cjs full` | 真实 Electron 应用端到端：首页榜单、智能输入、README、文件树与代码预览、Issues 列表与详情、Releases、设置与测速、404 错误态、关键词搜索、控制台零报错 |
| `node scripts/e2e-extended.cjs` | 扩展端到端：Release 深链、**真实下载发布资源并校验字节数**、收藏、自定义线路校验 / 添加 / 移除、全部线路禁用提示与恢复、后退 / 前进 |
| `node scripts/e2e-features.cjs` | 离线可跑的功能专项：侧边栏折叠 / 展开与持久化、多尺寸内容区宽度自适应、下载管理搜索 / 筛选 / 删除文件 / 清空、鼠标侧键前进后退与重复事件去重、**中英文界面切换与持久化** |
| `node scripts/e2e-layout.cjs` | 多尺寸布局审计（980×640 至 1440×900）：默认 / 长线路名 / 8 条最近访问 / 额度受限 / 极端压力 共 25 个状态，检测侧边栏底部与顶栏右侧文字是否被裁切、换行异常或溢出 |
| `node scripts/capture-docs.cjs` | 使用真实应用重新生成 README 所需的中英文界面截图与头图（需网络与已构建的 `dist/`） |
| `node scripts/e2e-packaged.cjs` | 打包后的 `win-unpacked/GitHarbor.exe` 独立启动冒烟测试（9 项） |
| `node scripts/e2e-portable.cjs` | 便携版 EXE 实测启动 + 生成便携数据目录 |

README 展示图位于 `docs/screenshots/`（`zh/`、`en/` 两套界面与头图），各 E2E 运行时的过程截图输出到 `docs/shots/`。

## 项目结构

```text
electron/                主进程
  main.cjs               窗口、IPC、设置持久化、下载、鼠标侧键
  network.cjs            线路调度、竞速 / 回退、缓存、头像、下载引擎
  preload.cjs            安全桥（contextBridge，仅暴露白名单 API）
  lib/routes.cjs         线路定义、URL 构造、智能输入解析（纯函数，可单测）
  lib/errors.cjs         错误分类与中文提示（纯函数，可单测）
  lib/store.cjs          原子写入的 JSON 存储
src/                     渲染层（React）
  App.jsx                外壳：标题栏、可折叠侧栏、顶栏、历史导航、快速上手
  api.js                 渲染层 API 客户端、取消令牌、头像队列
  downloads.js           下载任务与历史记录共享状态
  i18n.js                轻量多语言工具（中文原文作 key，tr() 即时切换）
  locales/               English 词典（en.js 与 en/*.js 分模块词典）
  pages/                 Home / Search / Repo / Files / Issues / Releases / Downloads / Settings
  components/            Avatar / ErrorState / Markdown / Modal / brand
  shared/                格式化、错误本地化、语言映射、URL 工具、Markdown 安全渲染
scripts/                 图标生成、开发启动、打包、文档截图与 E2E 测试脚本
tests/                   单元测试（node --test）
docs/screenshots/        README 展示截图（zh/ en/ 与头图）
docs/shots/              E2E 运行过程截图
.github/                 Issue 模板与 PR 模板
```

## 参与贡献

GitHarbor 欢迎任何形式的贡献：报告 Bug、提出功能建议、改进文案与翻译、完善文档或提交代码。

- 开始之前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)（开发环境、测试命令、新增语言的步骤与代码结构）。
- 提交问题时请使用 [Issue 模板](../../issues/new/choose)，附上系统版本、应用版本与（如有）错误卡片的诊断信息。
- **不会写代码也可以帮忙**：完善翻译、补充截图、反馈使用体验、在 README 中发现的错别字都很有价值。
- 如果 GitHarbor 对你有帮助，欢迎点一个 Star 让更多需要稳定访问 GitHub 的人看到它。

## 许可证与致谢

- 本项目基于 [Apache License 2.0](LICENSE) 开源，Copyright © 2026 GitHarbor contributors。
- 感谢以下开源项目：Electron、React、Vite、lucide-react、marked、DOMPurify、highlight.js、Fontsource（Manrope / JetBrains Mono）。
- GitHarbor 是独立开源项目，与 GitHub, Inc. 无任何关联；GitHub 是 GitHub, Inc. 的商标。
