# GitHarbor

一款专注于 **稳定、快速访问 GitHub 核心内容** 的 Windows 桌面工具（Electron + React）。

界面以暖纸色为主调，提供仓库搜索与发现、README 与源码文件预览、Issues / Pull Requests、Releases 与发布包下载等完整浏览体验；所有网络请求由主进程统一转发，内置 **多线路自动选线 + 故障回退**，即使 GitHub 官方直连不稳定，也能通过镜像线路继续浏览。

## 直接运行（无需安装）

| 产物 | 说明 |
| --- | --- |
| `release/GitHarbor-Setup-1.0.0.exe` | **安装版**（约 100 MB）。双击安装，可选择安装目录，自动创建桌面与开始菜单快捷方式，自带卸载程序。 |
| `release/GitHarbor-1.0.0-Portable.exe` | **便携版**（约 91 MB）。双击即运行；数据保存在 exe 同目录的 `GitHarbor-Data/` 中，可随手放进 U 盘。 |

系统要求：Windows 10 / 11（x64）。无需安装 Node.js 或任何运行库。

## 核心功能

- **发现与搜索**：近期热门 / 经典高星 / 最近更新三类榜单；支持关键词搜索、语言 / 最低星标 / 创建时间筛选、排序与分页。
- **智能输入**：顶部地址栏与首页搜索框可直接粘贴 `github.com` 的仓库、Issue、PR、Release 标签、分支 / 文件链接，回车直达对应视图；也支持 `owner/repo` 简写。
- **仓库详情**：星标 / 关注 / 分叉 / 开放问题等指标、语言占比、许可证、Topics、克隆地址；README 安全渲染（DOMPurify + 高亮，代码块可复制）。
- **文件浏览与预览**：
  - 完整文件树（GitHub Trees API，最多 3173 个文件本地即时筛选），大仓库自动切换按目录懒加载；
  - 源码语法高亮、行号、自动换行、复制全文；Markdown 渲染；图片 / 音频 / 视频预览；二进制文件清晰提示；
  - 支持切换分支与标签。
- **Issues 与 Pull Requests**：开启中 / 已关闭 / 全部筛选，按创建时间 / 更新时间 / 评论数排序，分页；详情页含正文、评论时间线、标签、指派人、关联引用与 @ 提及。
- **版本发布**：版本列表与详情、更新日志 Markdown、资源按平台分类筛选；**应用内直接下载发布包**（流式写盘 + 进度 + 取消 + 自动切换线路）。
- **下载管理**：集中管理历史下载文件，支持按文件名 / 仓库 / 路径搜索与按本地文件状态筛选；可打开文件、定位所在文件夹、复制路径、移除单条记录、删除本地文件、清空记录或清空并删除本地文件，侧边栏同步显示记录数量。
- **界面与交互**：侧边栏可折叠为图标栏（状态持久化，`Ctrl + B`），内容区域随可视宽度自适应铺满、卡片网格自动增减列数；鼠标侧键（后退 / 前进）与 `Alt + ←` / `Alt + →` 均可控制页面历史。
- **收藏与最近访问**：收藏仓库、最近访问自动记录，均持久化在本机。
- **线路与设置**：4 条内置线路 + 自定义前缀式镜像、一键测速、自动选线 / 手动锁定、GitHub Token（官方额度 60 → 5,000 次/小时，可访问私有仓库）、官方额度实时展示。

## 网络稳定性设计

| 场景 | 处理方式 |
| --- | --- |
| GitHub 官方直连慢或被重置 | 按资源类型自动选择候选线路，失败即顺序回退；原始文件 / 头像采用**错峰并发竞速**（最快可用响应获胜，其余立即取消） |
| 官方 API 匿名限流（60 次/小时） | 检测 `x-ratelimit-remaining: 0`，自动切换镜像 API（`gh-proxy.com/https://api.github.com/...`），并展示清晰的额度提示与重置倒计时；配置 Token 后优先官方直连 |
| 镜像返回 HTML 错误页 / 挂起 | 内容类型与正文校验，异常响应视为线路失败并切换；每条线路独立超时（API 5~9s / 原始文件 8s / 头像 5.5s） |
| 网络断开、超时、404、401、5xx | 统一错误分类（`OFFLINE / TIMEOUT / NETWORK / RATE_LIMITED / NOT_FOUND / UNAUTHORIZED / FORBIDDEN / SERVER_ERROR / INVALID_RESPONSE / TOO_LARGE`…），给出**发生了什么 + 怎么办 + 每条线路的尝试记录**，支持一键复制诊断信息 |
| 重复浏览 | 主进程内存快照缓存 + 单飞合并（并发同请求只发一次）+ 后台静默刷新；官方直连带 ETag 条件请求（304 不消耗额度）；API 快照落盘，启动秒开上次内容；头像缓存在磁盘，离线也能显示 |
| 私有仓库 | Token 仅随 **官方直连** 请求发送（`Authorization: Bearer`），绝不发送给任何加速镜像 |

## 便捷操作

- `Ctrl + K`：聚焦搜索
- `Ctrl + L`：聚焦地址栏
- `Ctrl + B`：折叠 / 展开侧边栏
- `F5` / `Ctrl + R`：重新加载当前页面
- `Alt + ←` / `Alt + →`：后退 / 前进
- 鼠标侧键：后退 / 前进
- `F11`：全屏

## 开发

```bash
npm install          # 安装依赖（已配置国内镜像 .npmrc）
npm run dev          # 启动 Vite + Electron 开发模式
npm test             # 运行核心逻辑单元测试（错误分类、线路构造、网络引擎）
npm run build        # 仅构建前端渲染层（dist/）
npm run dist         # 构建前端 + 打包 Windows 安装版与便携版到 release/
```

打包说明：
- `scripts/dist.mjs` 会优先使用本机 `node_modules/electron/dist`，无需重复下载 Electron；NSIS / 7zip 等打包工具默认走 `npmmirror.com` 镜像（可用 `ELECTRON_BUILDER_BINARIES_MIRROR` 覆盖）。
- 可用 `GITHARBOR_OUT_DIR` 指定输出目录；`node scripts/dist.mjs nsis` 或 `node scripts/dist.mjs portable` 可只打一种。

## 测试与验证

| 命令 | 覆盖内容 |
| --- | --- |
| `npm test` | 34 个单元测试：错误分类与提示文案、线路 URL 构造 / Token 隔离、线路候选与回退、限流与额度重置、缓存 / 单飞 / 后台刷新 / ETag 304、头像磁盘缓存、流式下载与断点清理、取消语义 |
| `node scripts/e2e-run.cjs full` | 真实 Electron 应用端到端：首页榜单、智能输入、README、文件树与代码预览、Issues 列表与详情、Releases、设置与测速、404 错误态、关键词搜索、控制台零报错 |
| `node scripts/e2e-extended.cjs` | 扩展端到端：Release 深链、**真实下载发布资源并校验字节数**、收藏、自定义线路校验 / 添加 / 移除、全部线路禁用提示与恢复、后退 / 前进 |
| `node scripts/e2e-layout.cjs` | 多尺寸布局审计（980×640 至 1440×900）：默认 / 长线路名 / 8 条最近访问 / 额度受限 / 极端压力 共 25 个状态，检测侧栏底部与顶栏右侧文字是否被裁切、换行异常或溢出 |
| `node scripts/e2e-features.cjs` | 功能专项端到端（离线可跑）：侧边栏折叠 / 展开与持久化、多尺寸内容区宽度自适应、下载管理搜索 / 筛选 / 删除文件 / 清空、鼠标侧键前进后退与重复事件去重 |
| `node scripts/e2e-packaged.cjs` | 打包后的 `win-unpacked/GitHarbor.exe` 独立启动冒烟测试（9 项） |
| `node scripts/e2e-portable.cjs` | 便携版 EXE 实测启动 + 生成便携数据目录 |

测试截图位于 `docs/shots/`。

## 目录结构

```
electron/            主进程
  main.cjs           窗口、IPC、设置持久化、下载、外链
  network.cjs        线路调度、竞速 / 回退、缓存、头像、下载引擎
  preload.cjs        安全桥（contextBridge，仅暴露白名单 API）
  lib/routes.cjs     线路定义、URL 构造、智能输入解析（纯函数，可单测）
  lib/errors.cjs     错误分类与中文提示（纯函数，可单测）
  lib/store.cjs      原子写入的 JSON 存储
src/                 渲染层（React）
  App.jsx            外壳：标题栏、侧栏（可折叠）、顶栏、历史导航、鼠标侧键、事件订阅
  api.js             渲染层 API 客户端、取消令牌、头像队列
  downloads.js       下载任务与历史记录共享状态
  pages/             Home / Search / Repo / Files / Issues / Releases / Downloads / Settings
  components/        Avatar / ErrorState / Markdown / Modal / brand
  shared/            格式化、语言映射、URL 工具、Markdown 安全渲染
scripts/             图标生成、开发启动、打包与 E2E 测试脚本
tests/               单元测试（node --test）
build/               应用图标（icon.ico / icon.png）
docs/shots/          验证截图
```

## 数据存放位置

- **安装版**：`%APPDATA%\GitHarbor\`（设置 `settings.json`、下载记录 `downloads.json`、接口快照 `api-cache.json`、头像缓存 `cache/avatars/`；侧边栏折叠状态保存在 `settings.json` 的 `sidebarCollapsed`）。
- **便携版**：exe 同目录 `GitHarbor-Data/`。
- **默认下载目录**：系统「下载」文件夹下的 `GitHarbor/`。

Token 仅保存在本机 `settings.json` 中，不会上传到任何第三方；如使用共享电脑，建议用完后在「线路与设置」中清除 Token。

## 许可证

MIT
