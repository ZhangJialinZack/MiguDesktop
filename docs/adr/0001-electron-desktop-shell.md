---
status: accepted
---

# Use Electron with TypeScript as the Desktop Shell

We chose Electron + TypeScript for MiguDesktop v1 rather than .NET WPF + WebView2 or Tauri v2. Because MiguDesktop wraps a live third-party web application (`music.migu.cn`), reliable preload injection, shared session handling for auth popups, native Chromium MediaSession/SMTC integration, Windows taskbar controls, global shortcuts, and `electron-updater` are critical; Electron makes all of these first-class with the already-installed Node.js/pnpm toolchain.

## Considered Options

- **Electron + TypeScript** (chosen): Mature Chromium preload/IPC bridge, single TypeScript codebase for main/preload/renderer, rich Windows desktop APIs, zero extra toolchain installation. Trade-off: larger installer (~80–100 MB) and higher RAM footprint.
- **.NET 8 WPF + WebView2**: Much smaller binary and lower memory, and .NET 8 is installed locally, but permanently Windows-only and requires maintaining a C#/XAML + JS bridge plus custom updater plumbing.
- **Tauri v2 + WebView2**: Lightweight and cross-platform, but Rust is not installed locally and injecting/coordinating scripts and popups across remote third-party origins is significantly more fragile.
