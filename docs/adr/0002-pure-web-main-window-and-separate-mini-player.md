---
status: accepted
---

# Reuse Official Web UI in Main Window and Separate Mini Player

The Main Window directly renders the unmodified Migu Music web UI with no application menu bar (and no `Alt`-key menu reveal) and no custom browser tab chrome; desktop-specific actions are accessed through the System Tray, right-click context menu, and Global Shortcuts. For mini mode, we use an independent, always-on-top frameless Mini Player window (~340×88) that hides the Main Window while audio keeps playing in the background, rather than shrinking the Main Window or injecting layout CSS into the website.

## Consequences

- Zero visual clutter over Migu's own interface and no fragile CSS overrides against upstream web layout changes.
- The Mini Player remains visually crisp and predictable regardless of how `music.migu.cn` behaves at small viewport widths, at the cost of syncing Playback State over IPC from the Player Bridge.
