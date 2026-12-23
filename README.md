<div align="center">

<img src="./assets/icon.png" alt="MiguDesktop Logo" width="96" height="96" />

# MiguDesktop

**支持 Windows 10/11 和 macOS 本地构建的轻量级咪咕音乐桌面端**

基于官方咪咕音乐 v5 网页版封装，补齐网页版缺失的**无损/至臻音质切换**、**内置任务栏歌词与悬浮桌面歌词**、**迷你播放器**、**系统托盘**与**全局快捷键**等原生桌面体验。

[![Version](https://img.shields.io/badge/version-v1.0.2-F5226D?style=flat-square)](https://github.com/ZhangJialinZack/MiguDesktop/tree/main/downloads)
[![Platform](https://img.shields.io/badge/platform-macOS%20arm64%20%7C%20Windows%20x64-0078D6?style=flat-square)](#-下载与安装)
[![Electron](https://img.shields.io/badge/Electron-45.7-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

[功能亮点](#-相比官方网页版新增的能力) · [效果预览](#-效果预览) · [下载安装](#-下载与安装) · [快捷键](#-默认全局快捷键) · [本地开发](#-本地开发与打包) · [免责声明](#-免责声明)

</div>

---

## ✨ 相比官方网页版新增的能力

MiguDesktop 直接承载咪咕音乐官方 v5 网页（`https://music.migu.cn/v5/`），不重写曲库、搜索、登录与推荐系统，而是聚焦补齐官方网页版缺少的桌面级体验：

| 能力 | 官方网页版 | MiguDesktop |
| --- | :---: | :---: |
| **多档音质切换（标准 / 高品 / 无损 SQ / 至臻 24bit）** | ❌ 固定标准音质 | ✅ 底部栏一键切换并**实时刷新当前曲目**，显示体积与自动降级提示 |
| **内置任务栏歌词** | ❌ 无 | ✅ 透明贴合 Windows 任务栏，空白区鼠标穿透，无需外挂第三方软件 |
| **悬浮桌面歌词** | ❌ 无 | ✅ 浅色/深色毛玻璃双主题、卡拉 OK 逐字进度、单/双行、字号配色、穿透锁定 |
| **独立迷你播放器** | ❌ 无 | ✅ `340×88` 置顶小窗，主窗口隐藏后音乐持续播放 |
| **系统托盘 & 关窗常驻** | ❌ 关标签即停播 | ✅ 最小化到托盘常驻、托盘完整播控菜单、开机静默自启 |
| **系统媒体键 & 全局快捷键** | ⚠️ 依赖浏览器焦点 | ✅ Windows SMTC 锁屏卡片、任务栏缩略图播控（Thumbar）、6 项全局热键 |
| **界面净化与桌面导航** | ❌ 含推广横幅/页脚/下载提示 | ✅ 无边框融合标题栏、返回/刷新导航键、自动隐藏顶部广告横幅与冗余元素 |
| **自动检查更新** | — | ✅ 接入 GitHub Releases，发现新版本主动提醒并支持一键下载安装 |

---

## 📸 效果预览

### 1. 主界面（原生 v5 界面净化 + 桌面导航与播控增强）

隐藏顶部推广横幅、右上角「客户端」下载入口、站点页脚、右侧反馈浮标与滚动条；左上注入「返回 / 刷新」按钮，左下提供独立设置入口，右下按 `[音质] → [词] → [更多] → [播放列表] → [音量]` 顺滑排布。

<div align="center">
  <img src="./screenshots/main-window.png" alt="MiguDesktop 主界面" width="900" />
</div>

### 2. 网页版没有的多档音质选择（实时切换 + 权限透明降级）

支持 `标准 PQ (128k)`、`高品 HQ (320k)`、`无损 SQ (FLAC)` 与 `至臻 24bit` 四档音质偏好，点击即可在保留当前播放进度的前提下实时重拉音频流，并在弹窗中展示当前曲目的格式与文件体积。  
严格遵循用户自身咪咕账号权限：若账号无对应会员权限或歌曲暂无该档位，由官方接口自动降级，底部胶囊以琥珀态明确展示实际播放档位并弹出说明。

<div align="center">
  <img src="./screenshots/audio-quality.png" alt="音质选择弹出菜单" width="640" />
</div>

### 3. 内置任务栏歌词（零外挂、空白区鼠标穿透）

无需安装任何第三方任务栏歌词软件，一键即可将歌词切换至任务栏模式：未悬停时透明贴合任务栏，仅在封面与歌词文字区域响应悬停与水平拖动，右侧空白区域自动鼠标穿透，不遮挡系统托盘图标；支持全屏应用自动暂避。

<div align="center">
  <img src="./screenshots/taskbar-lyrics.png" alt="任务栏歌词默认态与悬停态" width="860" />
</div>

### 4. 悬浮桌面歌词 & 独立迷你播放器

- **悬浮桌面歌词（`520×116`）**：支持浅色/深色毛玻璃一键切换、60fps 卡拉 OK 高亮进度条、单/双行模式、`20–44px` 字号、4 组高亮色以及鼠标穿透锁定。
- **迷你播放器（`340×88`）**：独立置顶无边框小窗，支持播控、拖动进度条、一键还原主窗口或隐藏至托盘。

<div align="center">
  <img src="./screenshots/lyrics-and-mini.png" alt="悬浮桌面歌词与迷你播放器" width="880" />
</div>

### 5. 独立设置中心

与咪咕 v5 浅色风格一致的独立设置窗，集中管理关窗行为、开机自启、自定义窗口尺寸（`900×600` 至 `3840×2160`）、默认音质、全局快捷键录制与冲突检测、歌词样式、更新检查以及缓存/登录清理。

<div align="center">
  <img src="./screenshots/settings.png" alt="MiguDesktop 设置窗口" width="600" />
</div>

---

## 外观与播放诊断

在「设置 → 常规与窗口 → 外观」选择跟随系统、日间或夜间。乐库、设置、迷你播放器和悬浮歌词同步切换，重启后保留选择。悬浮歌词上的主题按钮也可切换全局外观。

macOS 本地诊断日志位于 `~/Library/Application Support/MiguDesktop/playback.jsonl`。播放时每 10 秒采样，额外记录等待、恢复、跳转、音质变更和错误。仅保留当前文件和一份轮转备份，每份约 512 KiB，不记录媒体地址、歌曲名和登录凭据。

- 对照卡顿时间看 `waiting` 后的 `playing.waitMs` 和 `bufferedSec`。起播、切歌或拖动时的等待需单独判断。
- `errorCode` 为 2 表示网络错误，3 表示解码错误。单个 `stalled` 事件不能证明声音中断。
- `preferredQuality` 为偏好档位，`actualQuality` 是页面反馈或媒体地址推断的档位，无法判断时为 null。`tickDelayMs` 表示采样定时器的额外延迟。

## 📦 下载与安装

**macOS（Apple Silicon）**

[下载完整 DMG](https://github.com/ZhangJialinZack/MiguDesktop/releases/latest/download/MiguDesktop-mac-arm64.dmg) · [SHA256SUMS](https://github.com/ZhangJialinZack/MiguDesktop/releases/latest/download/SHA256SUMS) · [最新发布说明](https://github.com/ZhangJialinZack/MiguDesktop/releases/latest)

**备用分卷**（仅在完整 DMG 下载失败时使用）

- [分卷 1](https://github.com/ZhangJialinZack/MiguDesktop/raw/main/downloads/MiguDesktop-mac-arm64.dmg.part-aa)
- [分卷 2](https://github.com/ZhangJialinZack/MiguDesktop/raw/main/downloads/MiguDesktop-mac-arm64.dmg.part-ab)
- [SHA-256 校验值](https://github.com/ZhangJialinZack/MiguDesktop/raw/main/downloads/SHA256SUMS)

当前默认版本为 **Ad Hoc 临时签名测试版**，未使用 Developer ID 签名，未通过 Apple 公证。签名不验证开发者身份，macOS 可能阻止首次打开。仅适用于 Apple 芯片 Mac。

1. 将完整 DMG 和对应的 SHA256SUMS 下载到同一目录。
2. 已有完整 DMG 可跳过本步。如使用备用下载，请取两个分卷和分卷区的校验文件，然后合并：`cat MiguDesktop-mac-arm64.dmg.part-aa MiguDesktop-mac-arm64.dmg.part-ab > MiguDesktop-mac-arm64.dmg`
3. 运行 `shasum -a 256 -c SHA256SUMS`，确认结果为 OK。如果校验失败，请勿安装。仓库备用分卷对应的校验值为 `24fdb7eadb8d094a17437ad337b65f08451ada96bcebf665686c5da71e3f20c4`。
4. 打开 DMG，将 MiguDesktop 拖入「应用程序」，推出磁盘映像后从「应用程序」启动。
5. 若系统无法验证开发者，请先核对来源与校验值。仅在确认信任此版本时，前往「系统设置 → 隐私与安全性」使用「仍要打开」，或在应用图标上右键选择「打开」。若系统报告恶意软件或文件损坏，请停止安装。

**Windows 10 / 11 x64**

可按下方说明从源码构建，或使用上游仓库中的 Windows 安装包。

---

## ⌨️ 默认全局快捷键

所有快捷键均可在「设置 → 全局快捷键」中自由录制、清空或一键关闭；键盘自带的硬件媒体键由 Windows SMTC 原生接管。

macOS 上将表中的 `Ctrl + Alt` 替换为 `Command + Option`。例如 `⌘ + ⌥ + M` 切换迷你播放器，`⌘ + ⌥ + L` 切换桌面歌词。

| 功能 | 默认快捷键 |
| --- | --- |
| 播放 / 暂停 | `Ctrl + Alt + Space` |
| 上一首 | `Ctrl + Alt + Left` |
| 下一首 | `Ctrl + Alt + Right` |
| 切换迷你播放器 | `Ctrl + Alt + M` |
| 显示 / 隐藏主窗口 | `Ctrl + Alt + H` |
| 显示 / 隐藏桌面歌词 | `Ctrl + Alt + L` |

---

## 🛠️ 本地开发与打包

### 环境要求

- **操作系统**：Windows 10 / 11 x64
- **Node.js**：>= 20（当前在 Node.js 24 上验证）
- **包管理器**：pnpm 11（`koffi` 使用预编译原生模块，无需安装本地 C++ 编译工具链）

### 常用命令

```bash
# 安装依赖
pnpm install

# 构建并启动开发环境
pnpm dev

# TypeScript 严格类型检查
pnpm run typecheck

# 运行 Vitest 单元测试
pnpm test

# 编译主进程 / preload / 渲染层到 dist/
pnpm run build

# 打包 Windows x64 NSIS 安装程序（输出至 release/）
pnpm run dist:win
```

### 目录结构

```text
├── assets/                 # 应用、托盘与任务栏缩略图图标
├── downloads/              # Mac Ad Hoc 安装包分卷与 SHA256SUMS
├── screenshots/            # README 展示截图（不打入安装包）
├── scripts/                # esbuild 构建、dev 启动、图标生成与打包钩子
├── src/
│   ├── main/               # Electron 主进程（窗口、托盘、快捷键、更新、Win32 任务栏）
│   ├── preload/            # 隔离预加载脚本（媒体桥接、音质/歌词拦截、底部控件注入）
│   ├── renderer/           # 本地独立渲染窗（settings / mini-player / lyrics）
│   └── shared/             # 共享类型、IPC 契约、URL 安全策略、LRC 解析、音质逻辑
├── tests/                  # Vitest 单元测试（14 个测试文件）
├── electron-builder.yml    # Windows x64 NSIS 打包配置
└── package.json
```

---

### macOS 本地打包

在 Mac 上安装 Node.js 22 和 pnpm，进入项目根目录执行：

```bash
pnpm install --frozen-lockfile
pnpm run dist:mac
```

默认按本机架构生成 `release/mac-<架构>/MiguDesktop.app`（Intel 的目录为 `release/mac/`）、DMG 和 ZIP。可追加 `--arm64` 或 `--x64`。仅本机测试时可用 `pnpm run dist:mac -c.mac.identity=-` 指定临时签名。公开分发前需配置 Developer ID 签名和 Apple 公证。命令不会上传产物。

关闭窗口后可从 Dock 或菜单栏恢复。歌词建议使用悬浮模式。Windows 任务栏集成、登录启动和自动更新暂不支持 macOS。

## ⚠️ 免责声明

- 本项目为第三方非官方桌面封装客户端，与咪咕音乐、中国移动及相关权利人**无任何隶属或合作关系**。
- 所有音乐内容、歌词、网页界面与商标版权均归咪咕音乐及其权利人所有，本项目仅加载官方网页并调用官方接口。
- 本项目**不包含**任何 VIP 破解、鉴权绕过、音频下载或去 DRM 功能，所有高音质播放严格依赖用户本人的官方账号会员权限。
- 仅限个人学习与合法使用，请遵守咪咕音乐服务条款及当地法律法规。

---

## 🔗 友情链接

- [LINUX DO](https://linux.do/)
