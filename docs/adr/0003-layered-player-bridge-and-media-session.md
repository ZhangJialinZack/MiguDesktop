---
status: accepted
---

# Layered Player Bridge and MediaSession-First Hardware Controls

MiguDesktop synchronizes Playback State and triggers playback actions through a two-layer Player Bridge: Layer 1 hooks standard `HTMLMediaElement` events and `navigator.mediaSession` directly; Layer 2 isolates Migu-specific DOM selectors in a dedicated adapter module for track metadata and prev/next controls. Hardware media keys and Windows 10/11 SMTC are driven primarily through `navigator.mediaSession` rather than double-registering `MediaPlayPause`/`MediaNextTrack`/`MediaPreviousTrack` via Electron `globalShortcut`, preventing duplicate toggle events.

## Consequences

- Upstream DOM renames on `music.migu.cn` only require updating one isolated selector adapter file while core play/pause and time progress continue functioning via `HTMLMediaElement`.
- Hardware media keys, Bluetooth headset buttons, and Windows lock-screen/volume flyout metadata work natively through Chromium's SMTC integration without fighting Electron global shortcuts.
