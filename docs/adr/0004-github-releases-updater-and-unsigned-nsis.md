---
status: accepted
---

# GitHub Releases Auto-Updater with Browser Fallback and Unsigned NSIS Installer

MiguDesktop v1 distributes exclusively as an unsigned Windows x64 NSIS standard installer published to GitHub Releases (`luck9527c-eng/migu-music`), with no portable build in v1. Update checks use `electron-updater` against GitHub Releases (with a release-page browser link as fallback for users experiencing slow or blocked GitHub downloads in China), and updates require explicit user confirmation after viewing release notes rather than silently overwriting the app.

## Considered Options

- **GitHub Releases + `electron-updater` + browser fallback** (chosen): Zero server maintenance, supports both one-click in-app updates and manual browser downloads when GitHub CDN is unstable.
- **Self-hosted generic update server**: Faster downloads in China, but adds hosting and release-pipeline ops overhead not needed for v1.
- **NSIS + Portable + Code Signing**: Deferred; v1 accepts Windows SmartScreen prompts on first run and focuses on a single clean NSIS distribution path.
