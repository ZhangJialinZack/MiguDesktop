# MiguDesktop

MiguDesktop 是一个基于 Electron + TypeScript 的 Windows 10/11 咪咕音乐非官方桌面封装客户端。主窗口直接加载咪咕音乐官方 v5 网页（`https://music.migu.cn/v5/`），不重写音乐库、登录或流媒体后台，仅在其周围提供原生桌面窗口、系统托盘、媒体控制、桌面歌词与更新能力。

> 当前版本：`v1.0.0`

## 免责声明

- 本项目是第三方非官方桌面壳，与咪咕音乐、中国移动及相关权利人**没有任何关联**，也不代表其官方产品。
- 所有音乐内容、网页界面、商标与服务的版权/所有权归咪咕音乐及其权利人所有；本项目仅加载官方网页并调用官方接口。
- 本项目**不包含 VIP 破解、鉴权绕过、音频下载或去 DRM 功能**。音质切换与播放严格使用用户自己的咪咕官方账号权限，无权限或当前歌曲不支持指定档位时由官方服务自动降级。
- 请在遵守咪咕音乐服务条款及当地法律法规的前提下，仅用于个人学习与合法使用。因使用本项目产生的任何账号、版权或数据风险由使用者自行承担。
- `package.json` 中的许可证字段为 `UNLICENSED`，本项目未声明开源许可证。

## 核心功能

- **官方 v5 原生界面与轻量净化**：主窗口加载官方 v5 网页，隐藏站点 `客户端` 链接、站点底部栏、顶部推广 Banner、悬浮反馈图标与滚动条；在顶部 Logo 与搜索框之间注入返回/刷新按钮，左下角保留设置齿轮（`left: 24px`）。
- **独立窗口尺寸记忆**：主窗口默认 `1280×800`，可在 `900×600` 至 `3840×2160` 范围内调整（同时受当前屏幕可用区域限制）；位置、尺寸与最大化状态持久化，支持恢复默认尺寸。
- **音质选择与自动降级**：支持 `标准 PQ（128k）`、`高品 HQ（320k）`、`无损 SQ（FLAC）`、`至臻 24bit` 四档；底部播放栏音质胶囊弹出向上菜单，展示当前歌曲支持的音质与文件大小；偏好持久化在 `settings.audioQuality`，与设置窗口的「默认播放音质」双向同步。切换时尽量无感刷新当前曲目，不可用时由官方服务按账号权限自动降级；降级时胶囊以当前实际播放档位短标显示并带琥珀色 `.downgraded` 样式，弹层明确标注「偏好 / 当前实播」。
- **底部播放栏按钮顺序**：在 `.footer-player .right` 中严格按 `[音质] → [词] → [...] → [播放列表] → [音量]` 排列，兼容 900px–3840px 窗口宽度且不换行、不重叠；SPA 重渲染后自动恢复注入节点。
- **系统托盘与关窗行为**：关窗行为可选「最小化到系统托盘（默认）」或「直接退出程序」；托盘菜单提供播放/暂停、上一首/下一首、迷你播放器、显示主窗口、桌面歌词/任务栏歌词切换与锁定、开机自启、设置、检查更新与退出。
- **迷你播放器**：独立置顶无边框小窗（`340×88`，不占任务栏），显示当前曲目并提供播放控制、进度控制与返回主窗口；主窗口隐藏后音频保持播放。
- **系统媒体控制（SMTC）**：通过标准 `navigator.mediaSession` 输出曲目、封面、播放状态与时间轴，支持系统媒体键/锁屏媒体卡片；主窗口任务栏缩略图提供上一首/播放暂停/下一首按钮（Windows Thumbar）。
- **全局快捷键**：6 项可配置全局快捷键（播放/暂停 `Ctrl+Alt+Space`、上一首 `Ctrl+Alt+Left`、下一首 `Ctrl+Alt+Right`、切换迷你播放器 `Ctrl+Alt+M`、显示/隐藏主窗口 `Ctrl+Alt+H`、切换桌面歌词 `Ctrl+Alt+L`），支持总开关与冲突提示。
- **内置悬浮歌词与任务栏歌词**：
  - 悬浮歌词：透明置顶无焦点浮窗（固定 `520×116`），支持双行/单行、`20–44px` 字号、四组高亮色、鼠标穿透锁定、拖动位置记忆与悬停工具条。
  - 任务栏歌词：贴合任务栏的固定尺寸透明条（宽度 `380px`），支持左右贴靠对齐、水平拖动偏移记忆；通过 `koffi` 调用 Win32 API 处理前台切换/任务栏点击后的置顶恢复与真正全屏应用自动暂避。
- **开机自启**：打包版本通过 Windows 登录项设置开机静默启动到系统托盘。
- **GitHub Releases 自动检查更新**：基于 `electron-updater` 与 GitHub Releases（`luck9527c-eng/migu-music`），支持启动后静默检查与设置页手动检查、查看更新日志、下载并在用户确认后安装；下载受限时可跳转 Release 页面手动下载。
- **设置与数据管理**：独立设置窗口可配置关窗行为、默认音质、开机自启、窗口尺寸、全局快捷键、桌面歌词/任务栏歌词、更新与缓存清理（清除登录状态后重载官方页面）；本地配置保存在 `%APPDATA%\MiguDesktop\settings.json`。
- **单实例运行**：通过 Electron 单实例锁避免重复启动多个应用进程。

## 环境要求

- 操作系统：Windows 10 / 11 x64
- Node.js：20 及以上（构建目标 `node20`；当前版本在 Node.js 24 上验证）
- 包管理器：pnpm 11（仓库含 `pnpm-lock.yaml` 与 `pnpm-workspace.yaml`；当前版本在 pnpm 11 上验证）
- 无需 C++ 编译环境：`koffi` 使用预编译的 `@koromix/koffi-win32-x64` 原生模块，并已在 `pnpm-workspace.yaml` 中允许其安装脚本
- 首次执行打包命令时需要网络下载 Electron / NSIS 等 `electron-builder` 所需资源

## 开发、测试与构建

```bash
# 安装依赖
pnpm install

# 开发运行（构建并启动 Electron）
pnpm dev

# 类型检查（tsc --noEmit）
pnpm run typecheck

# 单元测试（vitest run）
pnpm test

# 构建主进程 / preload / 渲染层到 dist/
pnpm run build

# Windows x64 NSIS 安装包（输出到 release/）
pnpm run dist:win
```

可选命令：

```bash
# 重新生成 assets/ 下的 SVG / PNG / ICO / 托盘与任务栏缩略图图标
pnpm run generate:icons
```

打包说明：

- `pnpm run dist:win` 生成的标准安装包为 `release/MiguDesktop-Setup-1.0.0-x64.exe`（未签名的 Windows x64 NSIS 安装程序，首次运行可能触发 Windows SmartScreen 提示）。
- `koffi` 原生模块会通过 `asarUnpack` 解包到 `release/win-unpacked/resources/app.asar.unpacked/`，请保留 `win32_x64` 目录结构；安装包仅面向 Windows x64，不包含 macOS/Linux 原生二进制。
- `release/`、`dist/`、`node_modules/` 与日志文件已在 `.gitignore` 中排除，不应提交到版本库。

## 目录结构

```text
src/
  main/                     Electron 主进程
    index.ts                应用入口、生命周期、设置与 IPC 运行时
    main-window.ts          主窗口、边界记忆、导航/净化注入与任务栏缩略图按钮
    mini-player-window.ts   迷你播放器窗口
    lyrics-window.ts        悬浮 / 任务栏歌词窗口与公共逻辑
    win32-taskbar.ts        Win32 任务栏置顶与全屏暂避（koffi，可降级）
    settings-window.ts      设置窗口
    config-store.ts         settings.json 读写与原子持久化
    tray-manager.ts         系统托盘与菜单
    shortcut-manager.ts     全局快捷键注册与录制
    startup-manager.ts      开机自启（Windows 登录项）
    updater-manager.ts      GitHub Releases 自动更新
    window-bounds.ts / display.ts / updater-utils.ts
  preload/                  隔离预加载脚本
    migu-bridge.ts          官方页面桥：媒体会话、歌词/音质拦截、底部控件
    migu-selectors.ts       Migu v5 DOM 选择器适配
    mini-player-preload.ts / settings-preload.ts / lyrics-preload.ts
  renderer/                 本地渲染页面
    settings/               设置界面
    mini-player/            迷你播放器界面
    lyrics/                 悬浮歌词界面
  shared/                   主进程/preload/渲染层共享模块
    types.ts / defaults.ts / ipc.ts / audio-quality.ts
    lrc-parser.ts / url-policy.ts
scripts/
  build.mjs                 esbuild 构建与静态资源拷贝
  dev.mjs                   开发启动脚本
  generate-icons.mjs        图标资源生成
assets/                     应用、托盘与任务栏缩略图图标
tests/                      Vitest 单元测试（9 个测试文件）
docs/
  DEVELOPMENT_SPEC.md       开发规范与架构细节
  adr/                      架构决策记录（ADR 0001–0004）
GLOSSARY.md                 领域术语表
electron-builder.yml         Windows x64 NSIS 打包配置
package.json / pnpm-lock.yaml / pnpm-workspace.yaml
tsconfig.json / vitest.config.ts
```

## 文档

- [领域术语表（GLOSSARY.md）](./GLOSSARY.md)
- [开发规范（docs/DEVELOPMENT_SPEC.md）](./docs/DEVELOPMENT_SPEC.md)
- [架构决策记录（docs/adr/）](./docs/adr/)
  - [ADR 0001：Electron + TypeScript 桌面壳](./docs/adr/0001-electron-desktop-shell.md)
  - [ADR 0002：复用官方网页主窗口与独立迷你播放器](./docs/adr/0002-pure-web-main-window-and-separate-mini-player.md)
  - [ADR 0003：分层 Player Bridge 与 MediaSession 优先](./docs/adr/0003-layered-player-bridge-and-media-session.md)
  - [ADR 0004：GitHub Releases 自动更新与未签名 NSIS 安装包](./docs/adr/0004-github-releases-updater-and-unsigned-nsis.md)
