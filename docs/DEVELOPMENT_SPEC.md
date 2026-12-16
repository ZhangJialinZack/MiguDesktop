# MiguDesktop v1 Development Specification

> Terminology in this document follows [GLOSSARY.md](../GLOSSARY.md). Key architectural decisions are recorded in [docs/adr/](./adr/).

## 1. Product Identity & Scope

| Field | Value |
| --- | --- |
| Product Name | `MiguDesktop` |
| Package Name | `migu-desktop` |
| App ID | `com.migudesktop.app` |
| Release Version | `1.0.0` |
| Target Platform | Windows 10 / 11 (`x64`) |
| Official Web Entry | `https://music.migu.cn/` |
| GitHub Repository | `https://github.com/luck9527c-eng/migu-music` (`owner: luck9527c-eng`, `repo: migu-music`) |
| Distribution Artifact | Unsigned NSIS installer (`electron-builder --win nsis --x64`) only |

### Explicit Non-Goals (Do NOT Implement in v1)
- No reimplementation of music library, search, login backend, or audio streaming engine.
- No VIP bypass, audio downloading, or invasive layout rewrites. Only scoped UI polish on `music.migu.cn/v5` is permitted: hiding the redundant top-right `"客户端"` link, top promotional banner, site footer, floating feedback icon and visible scrollbars, plus mounting the compact top Back/Refresh controls and bottom-left Settings gear described in §5.1.
- No custom browser tab bar, no top application menu bar, and no `Alt`-key menu reveal.
- No local music scanner.
- No macOS or Linux builds, no portable zip/exe build, no commercial code signing.

---

## 2. Technology Stack & Tooling

- **Runtime**: Electron `45.7.0` + TypeScript (`strict: true`).
- **Package Manager**: `pnpm` 11 (`pnpm-lock.yaml`, lockfile v9); native `koffi` prebuilt binary is approved via `pnpm-workspace.yaml` `allowBuilds`.
- **Bundler**: `esbuild` via a lightweight Node build script (`scripts/build.mjs`) compiling:
  - Main process (`src/main/index.ts` → `dist/main/index.js`, CommonJS, platform `node`, external `electron`, `electron-updater` & `koffi`)
  - Preload scripts (`src/preload/migu-bridge.ts`, `src/preload/mini-player-preload.ts`, `src/preload/settings-preload.ts`, `src/preload/lyrics-preload.ts` → `dist/preload/*.js`, CommonJS, platform `node`, external `electron`)
  - Renderer scripts (`src/renderer/mini-player/main.ts`, `src/renderer/settings/main.ts`, `src/renderer/lyrics/main.ts` → `dist/renderer/.../main.js`, browser IIFE)
  - Copies static HTML/CSS files from `src/renderer/**` and generated icons from `assets/**` into `dist/`.
- **Auto-Updater**: `electron-updater` (GitHub provider) + fallback GitHub Releases REST API check when unpackaged or when direct download is blocked.
- **Packaging**: `electron-builder` (`nsis` target, `x64`, `oneClick: false`, `allowToChangeInstallationDirectory: true`, `createDesktopShortcut: true`, `createStartMenuShortcut: true`, `signAndEditExecutable: false` or unsigned default with icon embedded).
  - Note: Keep `signAndEditExecutable` true (default) only if `winCodeSign` works without signing cert; `electron-builder` embeds the `.ico` via rcedit when `signAndEditExecutable` is true and no `CSC_LINK` is set. Make sure `assets/icon.ico` is a valid multi-size Windows ICO file.
- **Testing**: `vitest` for automated unit tests of pure logic modules.

### Required `package.json` Scripts
- `generate:icons`: generates original SVG/PNG/ICO/tray/thumbar icon assets into `assets/`
- `build`: runs build script to emit `dist/`
- `dev`: builds and launches Electron (`electron .`)
- `typecheck`: `tsc --noEmit`
- `test`: `vitest run`
- `dist:win`: builds and runs `electron-builder --win nsis --x64`

---

## 3. Original Branding & Icon Assets

Create a reproducible Node script `scripts/generate-icons.mjs` (using pure Node / PNG encoding or `sharp` / `@resvg/resvg-js` — prefer zero-native-compilation-friction packages or pure JS PNG/ICO generation so `pnpm install` never fails on Windows without C++ build tools!).
- **Design Direction**: Original minimalist geometric icon — vibrant magenta-to-coral-orange (`#FF2E63` → `#FF7A45`) rounded-square badge with a stylized crisp white vinyl-disc + soundwave/musical-note motif (clearly a music player, completely distinct from Migu's official logo).
- **Outputs in `assets/`**:
  - `assets/icon.svg`: master vector source
  - `assets/icon.png`: 512×512 PNG (window & about icon)
  - `assets/icon.ico`: valid Windows ICO containing 16×16, 24×24, 32×32, 48×48, 64×64, 128×128, 256×256 PNG frames
  - `assets/tray-icon.png` (32×32) and `assets/tray-icon.ico` (16×16 & 32×32) for crisp Windows taskbar tray rendering
  - Taskbar Controls icons (`assets/thumbar-prev.png`, `assets/thumbar-play.png`, `assets/thumbar-pause.png`, `assets/thumbar-next.png`, crisp white glyphs on transparent 32×32 canvas for Windows dark/light taskbar thumbnail previews)

---

## 4. Directory Structure

```text
/
├── GLOSSARY.md
├── docs/
│   ├── DEVELOPMENT_SPEC.md
│   └── adr/
├── assets/
│   ├── icon.svg
│   ├── icon.png
│   ├── icon.ico
│   ├── tray-icon.png
│   ├── tray-icon.ico
│   └── thumbar-*.png
├── scripts/
│   ├── generate-icons.mjs
│   ├── build.mjs
│   ├── dev.mjs
│   └── after-pack.cjs
├── src/
│   ├── shared/
│   │   ├── types.ts              # Settings, PlaybackState, ShortcutAction, UpdateState, WindowBounds
│   │   ├── defaults.ts           # Default settings, shortcuts, bounds constants
│   │   ├── ipc.ts                # Strongly-typed IPC channel constants
│   │   ├── audio-quality.ts      # Four-tier audio quality metadata/parsing/rewrite helpers
│   │   ├── lrc-parser.ts         # LRC parser & active-line lookup
│   │   ├── bounded-cache.ts      # FIFO/LRU-style bounded cache/set helpers
│   │   ├── security-policy.ts    # Permission policy, HTTPS lyrics URL/redirect/stream limit helpers
│   │   ├── window-sizing.ts      # Settings window height clamping helper
│   │   └── url-policy.ts         # Pure URL classification (v5 migu-internal / auth-popup / external / unsafe)
│   ├── main/
│   │   ├── index.ts              # App lifecycle, single-instance lock, --hidden startup
│   │   ├── config-store.ts       # Typed atomic JSON config store in userData/settings.json
│   │   ├── display.ts            # Display lookup adapter for window bounds
│   │   ├── window-bounds.ts      # Pure display clamping & bounds validation
│   │   ├── main-window.ts        # Main Window creation, auth child windows, context menu, Thumbar
│   │   ├── mini-player-window.ts # Frameless always-on-top Mini Player window
│   │   ├── settings-window.ts    # Standalone Settings Window
│   │   ├── lyrics-window.ts      # Floating/taskbar desktop lyrics window controller
│   │   ├── win32-taskbar.ts      # Route A Win32 taskbar keepalive (koffi WinEvent hooks)
│   │   ├── tray-manager.ts       # System Tray icon, tooltip, single-click, context menu
│   │   ├── shortcut-manager.ts   # Global Shortcuts registration, validation, conflict reporting
│   │   ├── startup-manager.ts    # Windows Launch at Startup (--hidden)
│   │   ├── updater-manager.ts    # GitHub Releases + electron-updater + browser fallback
│   │   ├── updater-utils.ts      # Pure updater parsing/version helpers
│   │   └── ipc-handlers.ts       # Main-process IPC wiring
│   ├── preload/
│   │   ├── migu-selectors.ts     # Isolated Migu DOM selector & metadata extraction adapter
│   │   ├── migu-bridge.ts        # Layered Player Bridge + audio-quality/lyrics footer controls
│   │   ├── mini-player-preload.ts
│   │   ├── lyrics-preload.ts
│   │   └── settings-preload.ts
│   └── renderer/
│       ├── lyrics/
│       │   ├── index.html
│       │   ├── styles.css
│       │   └── main.ts
│       ├── mini-player/
│       │   ├── index.html
│       │   ├── styles.css
│       │   └── main.ts
│       └── settings/
│           ├── index.html
│           ├── styles.css
│           └── main.ts
├── tests/
│   ├── after-pack.test.ts
│   ├── audio-quality.test.ts
│   ├── bounded-cache.test.ts
│   ├── config-store.test.ts
│   ├── lrc-parser.test.ts
│   ├── migu-selectors.test.ts
│   ├── security-policy.test.ts
│   ├── shortcut-manager.test.ts
│   ├── updater-manager.test.ts
│   ├── updater-utils.test.ts
│   ├── url-policy.test.ts
│   ├── win32-taskbar.test.ts
│   ├── window-bounds.test.ts
│   └── window-sizing.test.ts
├── electron-builder.yml
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## 5. Detailed Functional Requirements

### 5.1 Main Window & Web Integration (`src/main/main-window.ts`, `src/shared/url-policy.ts`)
1. **Pure Official Web UI**:
   - Loads `https://music.migu.cn/` directly in the **Main Window**.
   - Clean integrated title bar: `titleBarStyle: 'hidden'` + transparent `titleBarOverlay` (`color: '#FFFFFF00'`, `symbolColor: '#4E5969'`, `height: 36`) keeps native Windows minimize/maximize/close controls while removing the legacy title/menu bar; `Menu.setApplicationMenu(null)` globally and `win.setMenu(null)` on every window so pressing `Alt` does **not** pop up a menu.
   - Use a realistic Chromium desktop User-Agent (strip `Electron/x.x.x` and `MiguDesktop/x.x.x` tokens so Migu web never rejects the browser or renders degraded fallback pages).
   - Persistent default session (`persist:migu` or default `userData` session) so user cookies, login state, playlists, and volume preferences survive restarts.
2. **Window Bounds & Custom Size (`src/main/window-bounds.ts`)**:
   - Default size: `1280 × 800`, minimum size: `900 × 600`.
   - Persist `width`, `height`, `x`, `y`, `isMaximized` (debounced on `resize` / `move` / `maximize` / `unmaximize`).
   - On restore, clamp bounds against `screen.getAllDisplays()` so a disconnected secondary monitor never strands the window off-screen.
   - Support programmatic resizing from the **Settings Window** (manual `width` × `height` inputs validated against `minWidth`/`minHeight` and current display work area, plus a "恢复默认 (1280×800)" button).
3. **URL & Popup Policy (`src/shared/url-policy.ts`)**:
   - Classify `window.open` / target / navigation URLs into four categories (highest priority first):
     - `auth-popup`: Known Migu / China Mobile / QQ / WeChat / Weibo / Alipay / Taobao login & SSO domains (`passport.migu.cn`, `cmpassport.com`, `10086.cn`, `open.weixin.qq.com`, `graph.qq.com`, `xui.ptlogin2.qq.com`, `ssl.ptlogin2.qq.com`, `ptlogin2.qq.com`, `api.weibo.com`, `open.weibo.cn`, `auth.alipay.com`, `openauth.alipay.com`, `login.taobao.com`, `oauth.taobao.com`). Allow opening in a clean child `BrowserWindow` sharing the same session (no menu bar, `parent: mainWindow`) so QR/OAuth sign-in completes seamlessly and closes itself on callback. This rule always takes precedence over the Migu host rules.
     - `migu-internal`: Strictly limited to the **Main Window v5 SPA** — hostname must be exactly `music.migu.cn` (case-insensitive), pathname must be `/` (seed entry redirects `301` to `/v5/`), `/v5`, or `/v5/...`, and the URL must not target `#/download/client` (including query variants such as `#/download/client?...` and subpaths such as `#/download/client/pc`) or its direct `/v5/download/client` path equivalents. Only these URLs may be loaded in the **Main Window**, where the Player Bridge preload is always attached.
     - `external`: Every other `http:` / `https:` URL — including all non-v5 `*.migu.cn` hosts/pages (`h5.nf.migu.cn`, `kf.migu.cn`, `pbs.migu.cn`, `www.migu.cn`, `music.migu.cn/v3/...`, old/player pages) and the excluded `music.migu.cn/v5/#/download/client` page, as well as all third-party domains. Never navigate the Main Window to these URLs; deny the in-app popup / prevent main-frame navigation and open the URL in the system default browser via `shell.openExternal(url)`.
     - `unsafe`: Non-`http:`/`https:` schemes (`javascript:`, `file:`, `data:`, `mailto:`, `ftp:`, `about:`, etc.) and invalid URLs → block (`preventDefault` / deny).
   - `handleWindowOpen`, `will-navigate`, and `will-redirect` (main frame only) enforce the same policy; `auth-popup` URLs intercepted during Main Window navigation/redirect are prevented and handed to a controlled auth child window. Auth child windows have no bridge preload, allow only official auth/Migu pages, reject unsafe protocols, send third-party URLs to the system browser, and apply the same guard to both `will-navigate` and `will-redirect`. An attempted in-page hash navigation to the excluded download-client route is intercepted, opened externally, and the Main Window is restored to the last safe v5 route. Initial `https://music.migu.cn/` → `301` → `https://music.migu.cn/v5/` loads normally, and the Main Window must never be hijacked away from the v5 SPA.
4. **Right-Click Context Menu**:
   - On the **Main Window**, show a concise native context menu:
     - If text selected or editable input focused: `复制`, `粘贴`, `全选`, separator.
     - Always: `后退` (enabled if `canGoBack`), `前进` (enabled if `canGoForward`), `刷新页面`, separator, `切换到迷你播放器`, `设置...`, `检查新版本`.
5. **Single Instance & Silent Startup (`src/main/index.ts`)**:
   - Call `app.requestSingleInstanceLock()`; if false, quit immediately.
   - On `second-instance`, restore and focus the active surface (if Mini Player is active, focus Mini Player or restore Main Window; otherwise show/restore/focus Main Window).
   - If launched with `--hidden` CLI flag (used by **Silent Startup**), create the **Main Window** with `show: false` so the app sits quietly in the **System Tray** until invoked.
6. **Close Behavior**:
   - `closeAction: 'minimize-to-tray' | 'quit'` (default: `'minimize-to-tray'`).
   - Intercept `close` event on **Main Window**: unless `isQuitting === true` or `closeAction === 'quit'`, call `event.preventDefault()` and `mainWindow.hide()`.
7. **v5 Page Polish & Injected Controls (`src/main/main-window.ts`, `src/preload/migu-bridge.ts`)**:
   - **Scoped CSS cleanup** (main-process `insertCSS` plus preload `<style>` fallback):
     - Hide redundant top-right `"客户端"` entry: `#pageHeader .download-login .right-login > .download-client`.
     - Hide site footer `.footer-container` and bottom-right feedback icon `.migu-operation img[title="意见反馈"]` / `[src*="feedback"]`.
     - Hide top promotional banner `.top-banner-wrap`; content below relies on the native `.migu-content` `padding-top: 24px` for natural header spacing (no negative-margin hacks).
     - Hide visible scrollbars (`scrollbar-width: none`, `::-webkit-scrollbar` zero width/height) while preserving mouse-wheel/trackpad scrolling.
   - **Top Back / Refresh controls**: preload mounts `#migudesktop-nav-controls` inside `#pageHeader .logo-search` immediately before `.search-content` (top-level document only; MutationObserver keeps it mounted across SPA re-renders; header-less routes remove it naturally).
     - Two 28×28 rounded buttons: `#migudesktop-nav-back` (`title="返回"`, disabled when `!navigationHistory.canGoBack()`) and `#migudesktop-nav-reload` (`title="刷新"`). Colors: `#5E6673` icon, transparent background with `#E8EBF0` border, hover `#F5226D` / `#FFF0F5`, disabled `#C9CDD4` with `cursor: default`.
     - Layout spacing keeps controls between logo and search box: logo `margin-right: 40px`, controls `gap: 8px` and `margin-right: 24px`, search `.search-content` `margin-left: 0`; search box shifts ~36px right relative to original gap and remains non-overlapping at the 900px minimum window width.
     - IPC: `BridgeNavigateBack`, `BridgeReload`, `BridgeGetNavState` (invoke), and `EventNavStateChanged`; main process validates `runtime.isMainSender(event.sender)` and keeps button state synced across `did-navigate`, `did-navigate-in-page`, and `did-finish-load`.
   - **Bottom-left Settings gear**: preload mounts `#migudesktop-settings-gear-btn` fixed at `left: 24px`, vertically centered in `.footer-player` (fallback `bottom: 22px`), 36×36 rounded 10px, `#5E6673` icon with hover `#F5226D` / `#FFF0F5`; clicking sends `BridgeOpenSettings` to open the Settings Window. Top-window only and kept alive by the same DOM observer.
   - **Desktop Lyrics toggle («词» button)**: preload mounts `#migudesktop-lyrics-btn` immediately right of the gear (`left: 66px`, 36×36, same center line, safely left of the footer cover at x≈144px), neutral `#5E6673` with active `#F5226D` / `#FFF0F5` state. Clicking sends `BridgeToggleLyrics`; visibility is synchronized through `BridgeGetLyricsVisible` / `EventLyricsVisibilityChanged`. Top-window only and kept alive by the same DOM observer.
   - No custom browser tab bar, native top menu, mouse side-button navigation listener, or `Alt+←/→` global shortcut is added.

### 5.2 Layered Player Bridge & System Media Controls (`src/preload/migu-bridge.ts`, `src/preload/migu-selectors.ts`)
1. **Security & Isolation**:
   - `contextIsolation: true`, `nodeIntegration: false`. Never expose Node/Electron APIs to `window` on `music.migu.cn`.
   - Main session permission handlers default-deny all renderer permission requests; only `fullscreen` / `mediaKeySystem` are allowed, and only when both the requesting frame URL and the top-level WebContents URL are `https://music.migu.cn` (preventing third-party iframe privilege inheritance).
   - The isolated preload verifies `location.hostname === 'music.migu.cn'` before injecting the main-world bridge or mounting UI controls; main-world/isolated `message` listeners require `event.source === window`, the per-session token, a message-type whitelist, and bounded rates/payload sizes.
2. **Layer 1 — Standard Audio & MediaSession Observation**:
   - Observe active `<audio>` / `<video>` elements (also hook `HTMLMediaElement.prototype.play` / `Audio` constructor safely via injected main-world bridge script or DOM observer so detached `new Audio()` instances used by web players are ALSO captured!).
   - Important: Many Chinese web music players (including Howler.js / custom audio managers) play via `new Audio()` **not attached to the DOM**! Therefore, the bridge MUST observe both DOM `<audio>` tags AND `HTMLMediaElement.prototype` playback events (via an isolated main-world bridge messaging via `window.postMessage` with a per-session secret token to the preload script, or cleanly via `webFrame.executeJavaScript` in main world).
   - Sync `navigator.mediaSession.metadata` (`title`, `artist`, `artwork`) and `navigator.mediaSession.playbackState` (`'playing' | 'paused' | 'none'`), and register `navigator.mediaSession.setActionHandler` for `'play'`, `'pause'`, `'previoustrack'`, `'nexttrack'`.
   - This enables native Windows 10/11 **System Media Controls** (SMTC lock-screen/volume overlay, keyboard media keys, Bluetooth headset controls) automatically without conflicting with Electron `globalShortcut`.
   - **SMTC timeline hardening**: refresh `setPositionState` immediately on urgent media events (`play` / `playing` / `pause` / `seeked` / `durationchange` / `loadedmetadata` / track changes), include playing/paused rate in the dedupe key, clamp `0 <= position <= duration` with `duration > 0`, use a tiny positive rate while paused (Chromium rejects `playbackRate: 0`), and calibrate every ~2s while playing so taskbar lyric tools (e.g. ANYNC/TaskbarLyrics) stay aligned.
   - **Migu official LRC pipeline**: the self-contained main-world bridge safely wraps `window.fetch` and `XMLHttpRequest` (streamed side-channel observation only, skipping audio/video/image/octet-stream and capping inspection at 1.5MB; never altering page behavior) to capture `lrcUrl` catalog entries (including `by-songids` JSON) and direct LRC responses. Main-world media references use `WeakRef` + `WeakSet` with bounded FIFO catalogs/keys, and `MutationObserver` media scans are throttled to ~200ms. The isolated preload also scans persisted player state (`localStorage`), resolves the current track's `lrcUrl` / raw LRC after validating persisted title/artist metadata, deduplicates and reports `BridgeLyrics` to main. Raw lyrics are accepted only when paired with a validated `https://*.migu.cn` URL. Main validates HTTPS Migu URLs (`*.migu.cn`, default port, no userinfo), requires message title to match the actual playing track, fetches LRC with `redirect: 'manual'` (max 3 validated redirects), a 10s `AbortController` timeout and a 300KB streamed byte cap, caches up to 60 parsed results with in-flight dedupe and stale-request guards, and publishes normalized `LyricsState` (`idle` / `loading` / `ready` / `empty`).
3. **Layer 2 — Isolated Migu Selector Adapter (`src/preload/migu-selectors.ts`)**:
   - Pure, testable module containing candidate selectors and heuristic fallbacks for `music.migu.cn`:
     - Play/Pause button selector candidates
     - Previous track button selector candidates
     - Next track button selector candidates
     - Track title, artist name, album cover `<img>` / background-image, and time/progress text fallbacks
   - Command execution order for `playPause`:
     1. Try clicking Migu's play/pause control button (keeps Migu UI state in sync).
     2. Fallback to toggling the active `HTMLMediaElement` directly (`audio.paused ? audio.play() : audio.pause()`).
   - Command execution for `previousTrack` / `nextTrack`:
     1. Click the matched Migu prev/next control button.
     2. Fallback to dispatching Migu keyboard shortcuts if present.
   - Emit deduplicated/throttled `PlaybackState` snapshots (`title`, `artist`, `coverUrl`, `isPlaying`, `currentTime`, `duration`, `canControl`, `updatedAt`) to main process via IPC whenever state meaningfully changes (and ~500ms tick while playing).
4. **Windows Taskbar Controls (`setThumbarButtons`)**:
   - Attach 3 thumbnail toolbar buttons to **Main Window**: `上一首`, `播放`/`暂停` (icon & tooltip dynamically update with `PlaybackState.isPlaying`), `下一首`.

### 5.3 Mini Player (`src/main/mini-player-window.ts`, `src/renderer/mini-player/`)
- **Dimensions & Frame**: `340 × 88` px, `frame: false`, `resizable: false`, `maximizable: false`, `minimizable: false`, `alwaysOnTop: true`, `skipTaskbar: true`, `transparent: false` (crisp Migu-v5-aligned light white surface `#FFFFFF` with subtle 1px border `#E5E8EF`, magenta-pink `#F5226D` primary play button, and custom top/side drag region `-webkit-app-region: drag`, interactive buttons marked `-webkit-app-region: no-drag`).
- **Position Persistence**: Remember last `(x, y)` in `settings.json`, clamped to visible displays on show (default: bottom-right of primary display work area with 24px margin).
- **Mode Switching**:
  - Entering **Mini Player** mode: hide **Main Window** (audio continues uninterrupted), show & focus **Mini Player**.
  - Clicking **Restore Main Window** button (or triggering `toggleMiniPlayer` shortcut / tray menu): hide **Mini Player**, show & focus **Main Window**.
  - Clicking **Hide to Tray** button on **Mini Player**: hide **Mini Player** (app remains running in **System Tray**).
- **UI Elements**:
  - Left: 56×56 rounded album cover (`coverUrl`, fallback to stylized vinyl icon when unavailable).
  - Middle: Single-line ellipsis Track Title (bold, 13px) + Artist Name (muted, 11px); when idle shows `MiguDesktop` / `等待播放`.
  - Right: Compact icon buttons for `上一首`, `播放/暂停` (accent coral/magenta circular button), `下一首`, plus top-right micro utility buttons: `还原主窗口` and `最小化到托盘`.
  - Bottom edge: 3px thin playback progress bar (`currentTime / duration`) rendered in coral-magenta gradient; clicking the progress bar sends a `seek` command when `duration > 0`.

### 5.4 System Tray (`src/main/tray-manager.ts`)
- Icon: `assets/tray-icon.ico` (fallback `assets/tray-icon.png`).
- Tooltip: `MiguDesktop` when idle, or `MiguDesktop — <title> - <artist>` when track metadata is present.
- **Single Left-Click**: Toggle visibility of the currently active mode (if currently in Mini Player mode, toggle Mini Player visibility; otherwise toggle Main Window show/focus vs hide).
- **Right-Click Context Menu**:
  1. `<当前曲目：歌名 - 歌手>` or `未在播放` (disabled label)
  2. Separator
  3. `暂停` / `播放` (dynamic label)
  4. `上一首`
  5. `下一首`
  6. Separator
  7. `切换到迷你播放器` / `返回主窗口` (dynamic label)
  8. `显示主窗口`
  9. `设置...`
   10. `显示桌面歌词` / `隐藏桌面歌词` (dynamic)
   11. `切换为任务栏歌词` / `切换为悬浮桌面歌词` (dynamic; toggles lyrics surface)
   12. `锁定桌面歌词` / `解锁桌面歌词` (dynamic)
   13. `开机自动启动` (checkbox synced with settings)
   14. `检查新版本`
   15. Separator
   16. `退出 MiguDesktop`

### 5.5 Global Shortcuts (`src/main/shortcut-manager.ts`)
- **Configurable Actions & Default Accelerators**:
  - `playPause`: `CommandOrControl+Alt+Space`
  - `previousTrack`: `CommandOrControl+Alt+Left`
  - `nextTrack`: `CommandOrControl+Alt+Right`
  - `toggleMiniPlayer`: `CommandOrControl+Alt+M`
  - `toggleMainWindow`: `CommandOrControl+Alt+H`
  - `toggleDesktopLyrics`: `CommandOrControl+Alt+L`
- **Master Toggle**: `shortcuts.enabled` (default `true`). When disabled, unregister all custom global shortcuts.
- **Validation & Conflict Detection**:
  - Validate Electron accelerator syntax before registering.
  - Detect internal duplicates (two actions assigned the same accelerator).
  - Capture `globalShortcut.register()` boolean return value; if `false`, record conflict status (`conflictReason: 'occupied-by-system'`) without crashing.
  - Expose per-action status map (`Record<ShortcutAction, { accelerator: string; registered: boolean; error?: string }>`) to the **Settings Window** so users immediately see green/red status badges.
- **Media Keys Coexistence**: Do **not** blindly register `MediaPlayPause` / `MediaPreviousTrack` / `MediaNextTrack` in `globalShortcut` when `navigator.mediaSession` is handling SMTC, to avoid double-triggering playback toggles.

### 5.6 Launch at Startup (`src/main/startup-manager.ts`)
- Default: `launchAtStartup: false`.
- When toggled on in **Settings Window** or **System Tray**:
  - Call `app.setLoginItemSettings({ openAtLogin: true, path: process.execPath, args: ['--hidden'] })` when `app.isPackaged` is true (in unpackaged dev mode, persist the setting and return a friendly notice or avoid registering `electron.exe` without app path).
- When toggled off:
  - Call `app.setLoginItemSettings({ openAtLogin: false, path: process.execPath, args: ['--hidden'] })`.

### 5.7 Auto-Updater (`src/main/updater-manager.ts`)
- Configured for GitHub repository `luck9527c-eng/migu-music`.
- `autoUpdater.autoDownload = false`, `autoUpdater.autoInstallOnAppQuit = true`.
- **Automatic Check**: When `settings.autoCheckUpdates === true` and `app.isPackaged === true`, perform a quiet background check 5 seconds after startup (silent if up-to-date or offline; only notify user if a newer version exists).
- **Manual Check**: Available from **System Tray** and **Settings Window** at any time (even in dev mode via GitHub Releases API fallback `https://api.github.com/repos/luck9527c-eng/migu-music/releases/latest` with a sensible `User-Agent` header and 10s timeout).
- **Update Available UX**:
  - Emit structured `UpdateState` (`idle`, `checking`, `available`, `not-available`, `downloading`, `downloaded`, `error`) including `latestVersion`, `releaseNotes`, `releaseUrl`, `progressPercent`, `errorMessage`.
  - When a new version is found, surface a clear prompt / update banner in the **Settings Window** (or open a clean update notification dialog if Settings is closed) showing the version number and changelog, offering:
    1. **立即下载并安装** (triggers `autoUpdater.downloadUpdate()` with live progress, then `autoUpdater.quitAndInstall()` on confirmation)
    2. **前往 GitHub Release 下载** (`shell.openExternal(releaseUrl)` — reliable fallback when GitHub CDN is slow or blocked)
    3. **稍后提醒**

### 5.8 Settings Window (`src/main/settings-window.ts`, `src/renderer/settings/`)
- Standalone singleton `BrowserWindow` (`640` wide; height `min(680, max(480, primaryDisplay.workAreaSize.height - 40))` so small/high-DPI screens stay fully visible, `resizable: false`, `autoHideMenuBar: false`, `setMenu(null)`, vertical `.content` scrolling, clean bright light theme matching `music.migu.cn/v5/`: `#F7F8FA` canvas, `#FFFFFF` rounded cards with `#ECEEF2` hairline borders, `#F2F4F7` soft gray pills/inputs, `#1D2129` primary text, `#86909C` secondary text, and Migu magenta-pink `#F5226D` primary accent).
- Sections:
  1. **常规与窗口**：
     - 关窗行为单选：`最小化到系统托盘（默认）` / `直接退出程序`
     - 开机自动启动开关（附说明：“启用后开机时静默启动到系统托盘”）
     - 自定义窗口尺寸：宽 (`900–3840`) × 高 (`600–2160`) 数字输入框 + `应用尺寸` 按钮 + `恢复默认 (1280×800)` 按钮
  2. **音频播放**：
     - 「默认播放音质」四档单选：`至臻 24bit`（SVIP）、`无损 SQ`（VIP · FLAC）、`高品 HQ`（VIP · 320k）、`标准 PQ`（默认 · 128k），与主窗口底部播放栏双向同步
  3. **全局快捷键**：
     - 启用全局快捷键总开关
     - 6 项快捷键交互式录键输入框（含「切换桌面歌词」`CommandOrControl+Alt+L`，支持 `Esc` 取消、`Backspace` 清空，实时显示注册成功或冲突提示）
     - `恢复默认快捷键` 按钮
  4. **桌面歌词与任务栏联动**：
     - `显示桌面歌词` / `锁定桌面歌词（鼠标穿透）` 开关
     - 显示行数单选：`双行`（默认）/ `单行`
     - 字号滑块 `20–44px`（默认 28），高亮颜色四组预设：`#FF2E63` 咪咕玫红 / `#FFFFFF` 纯净白 / `#38BDF8` 晴空蓝 / `#FBBF24` 暖金色
     - 歌词展示形式：悬浮桌面歌词（默认）/ 任务栏歌词（贴合任务栏），以及任务栏贴靠位置与位置重置
     - Windows SMTC 兼容说明（标准媒体会话元数据与时间轴输出）
  5. **版本与更新**：
     - 当前版本号展示
     - 启动时自动检查新版本开关
     - `检查新版本` 按钮 + 状态展示区（发现新版本时展示更新日志、下载进度条、`下载并安装` 与 `在浏览器打开 Release 页` 按钮）
  6. **缓存与登录**：
     - `清除缓存与登录状态` 按钮（带二次确认，清理 session cache & cookies 后重载官方网页）
  7. **关于 MiguDesktop**：
      - 展示原创图标、应用名称、版本号、GitHub 仓库链接，以及“本软件为非官方第三方桌面封装壳，网页内容与服务版权归咪咕音乐所有”的简明声明

### 5.9 Desktop Lyrics (`src/main/lyrics-window.ts`, `src/preload/lyrics-preload.ts`, `src/renderer/lyrics/`, `src/shared/lrc-parser.ts`)
- **LRC Parser**: supports `[mm:ss.xx]`, `[mm:ss.xxx]`, `[mm:ss]`, multi-timestamp lines, metadata filtering, BOM/CRLF and `[offset:ms]` (positive values advance lyrics, clamped at 0), sorted ascending; `findActiveLyricIndex` returns `-1` before the first line / invalid input and handles duplicate timestamps.
- **Window**: floating surface is fixed at `520 × 116` logical px (`resizable: false`), frameless, transparent (`#00000000`), non-focusable (`focusable: false`), `alwaysOnTop` (Route A event-driven topmost), `skipTaskbar`, `hasShadow: false`; shown with `showInactive()` so it never steals focus; default placement is bottom-centered on the primary work area with a 28px margin; saved positions are clamped to an overlapping connected display, with fallback to default when that display disconnects. Only user-moved positions persist. Taskbar surface is a fixed `380px`-wide strip centered vertically in the taskbar; both surfaces use fixed-size custom pointer dragging.
- **Interaction**: root `-webkit-app-region: drag`; hover reveals frosted backdrop and a `no-drag` control bar (previous / play-pause / next, font `A−`/`A+`, single/double line toggle, lock, close). Pointer drag ends cleanly on `pointerup`/`pointercancel`/`lostpointercapture` and `window.blur`; the main controller also clears stale drag state after 15s without `moveDrag` so taskbar topmost recovery cannot stay paused. Locked mode enables `setIgnoreMouseEvents(true, { forward: true })` and hides all hover chrome (fully click-through until unlocked from tray/settings).
- **Rendering**: transparent idle state `MiguDesktop · 等待播放`; loading state shows track + `正在加载歌词…`; empty state shows `歌名 - 歌手` + `纯音乐 / 暂无歌词`; ready state highlights the active line in the chosen accent with strong dark multi-layer outline for light/dark wallpapers and shows the next line at 72% size in double mode. A local 120ms interpolation timer uses `isPlaying` + `updatedAt` for smooth transitions between bridge snapshots.
- **Settings & Shortcut**: `settings.lyrics` (`visible`, `locked`, `surface`, `mode`, `fontSize`, `accentColor`, `position`, `taskbarAlign`, `taskbarOffsetX`) sanitized on load; global shortcut `toggleDesktopLyrics`; IPC `LyricsGetSnapshot`, `LyricsCommand`, `EventLyricsStateChanged`, `EventLyricsSettingsChanged`, plus settings `SettingsSetLyrics` (no external TaskbarLyrics download link or IPC).
- **Taskbar surface & Win32 integration (`src/main/win32-taskbar.ts`)**: `surface: 'taskbar'` renders a compact transparent strip (with imperceptible `rgba(128,128,128,0.01)` hit-target alpha when unlocked) with left/right alignment, persisted horizontal offset and fixed-size pointer dragging (`setBounds` locked to width & vertical center; `move` persistence suppressed while dragging). `app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')` is enabled at startup so Chromium does not hide the child `Chrome_RenderWidgetHostHWND` (`vis=False`) when the Windows 11 Start Menu temporarily covers the taskbar strip. All Koffi/Win32 calls are isolated in `win32-taskbar.ts` (lazy-loaded, non-Windows no-op, all exceptions swallowed) using Route A exclusively: `SetWinEventHook(EVENT_SYSTEM_FOREGROUND / EVENT_SYSTEM_CAPTURESTART)` + 500ms keepalive + burst reasserts. On foreground/capture transitions (excluding the lyrics window's own HWND and active drags), it bounces `HWND_NOTOPMOST` → `HWND_TOPMOST` (`SWP_NOMOVE|SWP_NOSIZE|SWP_NOACTIVATE`) so the strip immediately re-surfaces and accepts clicks and dragging again after closing the Start Menu; on idle keepalive ticks it checks `isAboveShellTray(hwnd)` (`FindWindowW('Shell_TrayWnd')` + `GetWindow(GW_HWNDPREV)`) and skips when already above the taskbar. It yields (opacity/topmost off) when a real fullscreen non-shell foreground window is detected and restores afterwards. `koffi` is a production dependency and external in the main-process bundle; if it fails to load, a pure Electron topmost fallback timer is used.

### 5.10 Audio Quality & Footer Player Controls (`src/shared/audio-quality.ts`, `src/preload/migu-bridge.ts`, `src/renderer/settings/`)
- **Contract & persistence**: `AudioQuality = 'PQ' | 'HQ' | 'SQ' | 'ZQ24'`, default `PQ`; `settings.audioQuality` is sanitized back to `PQ` for legacy/malformed values and cloned defensively. IPC adds `BridgeGetAudioQuality` / `BridgeSetAudioQuality`, main → preload `EventAudioQualityChanged`, and settings `SettingsSetAudioQuality`; the Settings window's 「默认播放音质」 radio group and the footer quality button stay bidirectionally synchronized.
- **Verified Migu v5 playback calls**: `by-songids/v2.0` is an XHR GET at `https://app.c.nf.migu.cn/MIGUM3.0/resource/song/by-songids/v2.0?songId=...` returning `data[].audioFormats[]` with `formatType` (`PQ`/`HQ`/`SQ`/`ZQ24`), `showTags` / `showTagsNew` (`vip` / `tl-vip`), `isize` / `asize`, `iformat` / `aformat` (older `newRateFormats` / `rateFormats` and `size` / `androidSize` / `iosSize` / `fileType` are also parsed). Playback uses XHR GET `https://app.c.nf.migu.cn/strategy/pc/listen/v2.0?...&contentId=...&toneFlag=PQ` with encrypted blob response (`signature: 1`); the hook rewrites only `toneFlag` (JSON/form body support included for POST) and adds `lowerQualityContentId=contentId` only when absent for higher tiers so the official server performs account/permission/availability demotion (no auth bypass).
- **Main-world interception**: self-contained `installMainWorldBridge` wraps both `fetch` and `XMLHttpRequest.open/send`; caches formats by `contentId` / `songId` / title+artist, extracts catalog entries for the popover, resolves the highest supported quality without exceeding the user preference, and skips encrypted listen response bodies. It also captures the SDK's own decrypted `media` log (`audioFormatType` / `cannotCode` / `auditionsLength`) for authoritative actual-quality display and attempts a state-preserving reload when switching quality. It falls back to the Electron/main fallback paths when `koffi` or hooks are unavailable.
- **Footer UI & layout**: `[音质]` and `[词]` mount directly inside `.footer-player .right` before the native controls with strict order `[音质] → [词] → [...] → [播放列表] → [音量]`; the obsolete bottom-left fixed lyrics button is removed (gear stays at `left: 24px`). The quality pill is a compact `24px` rounded capsule showing `标准` / `高品` / `无损` / `至臻`; when the effective actual quality is lower than the preference, the capsule shows the actual tier short label with an amber `.downgraded` style while the global preference is preserved. Its fixed popover above lists all four tiers (`至臻 24bit` SVIP / `无损 SQ` VIP FLAC / `高品 HQ` VIP 320k / `标准 PQ` 免费 128k), per-song sizes or `当前歌曲暂不支持`, check mark, a `偏好：… · 当前实播：…` downgrade hint, and a permission/demotion footnote. Footer CSS enforces no-wrap/no-overlap from 900px to 3840px (compact flex gaps and responsive progress bar/padding at `max-width: 1440px`).

---

## 6. Verification & Acceptance Criteria

Before reporting completion, all of the following MUST pass:
1. `pnpm run generate:icons` succeeds and produces valid SVG, PNG, multi-frame `.ico`, tray icons, and thumbar PNGs.
2. `pnpm run typecheck` exits `0` with zero TypeScript errors (`strict: true`).
3. `pnpm test` runs `vitest` and all unit tests pass (`after-pack`, `audio-quality`, `bounded-cache`, `config-store`, `lrc-parser`, `migu-selectors`, `security-policy`, `shortcut-manager`, `updater-manager`, `updater-utils`, `url-policy`, `win32-taskbar`, `window-bounds`, `window-sizing`).
4. `pnpm run build` exits `0` and emits all main, preload, renderer, and asset outputs under `dist/`.
5. `pnpm run dist:win` produces a valid Windows x64 NSIS `.exe` installer under `release/` (or if network download of Electron/NSIS binaries is needed, verify cleanly and report exact artifact path & size).
6. Smoke-check Electron startup if possible (or verify main bundle loads cleanly without syntax/require errors).
7. URL-policy / anti-hijack smoke check: loading `https://music.migu.cn/` redirects to `https://music.migu.cn/v5/` and renders the SPA; attempts (`window.open` / `location.href` / hash route) to reach `#/download/client` or non-v5 Migu pages such as `https://h5.nf.migu.cn/...` from inside the Main Window must open externally and never replace the v5 SPA.
