# MiguDesktop

MiguDesktop is a Windows desktop wrapper around the official Migu Music web application that adds native desktop window management, system media integration, tray lifecycle, and updates without reimplementing the music backend.

## Language

### Windows & Surfaces

**Main Window**:
The primary desktop window displaying the unmodified official Migu Music web interface with no application menu bar.
_Avoid_: Browser window, home window, full window

**Mini Player**:
An independent, always-on-top compact floating control bar that shows active track metadata and playback controls while the **Main Window** is hidden in the background.
_Avoid_: Small window, widget, floating bar, PIP

**Desktop Lyrics**:
A transparent, always-on-top floating lyric overlay synchronized to active **Playback State** using official Migu LRC timestamps, with mouse click-through locking and customizable typography.
_Avoid_: Floating lyrics, OSD lyrics, karaoke bar

**Settings Window**:
A standalone local desktop window for configuring **Close Behavior**, **Window Bounds**, **Global Shortcuts**, **Launch at Startup**, updates, and web session cache.
_Avoid_: Preferences dialog, options modal, config panel

**System Tray**:
The Windows notification-area icon and context menu that keeps **MiguDesktop** accessible when the **Main Window** is hidden.
_Avoid_: Status bar, menu bar icon, notification icon

### Playback & Control

**Player Bridge**:
The runtime integration layer inside the web session that observes **Playback State**, populates **System Media Controls**, and executes playback commands against the official web player.
_Avoid_: Scraper, injector, controller script

**Playback State**:
The current snapshot of the active track—title, artist, cover image, playing status, elapsed time, and duration—shared across the **Mini Player**, **System Tray**, **Taskbar Controls**, and **System Media Controls**.
_Avoid_: Song info, player status, now playing object

**System Media Controls**:
Windows 10/11 hardware media keys, Bluetooth headset buttons, and the OS lock-screen/volume media overlay (SMTC) bound to active playback.
_Avoid_: OS controls, media overlay, hardware buttons

**Taskbar Controls**:
The previous, play/pause, and next action buttons embedded in the Windows taskbar thumbnail preview for the **Main Window**.
_Avoid_: Thumbar, preview buttons

**Global Shortcuts**:
User-configurable system-wide keyboard combinations that control playback or toggle the **Main Window** and **Mini Player** even when **MiguDesktop** is unfocused.
_Avoid_: Hotkeys, keybindings, accelerators

### Lifecycle & Distribution

**Close Behavior**:
The user-configured action taken when clicking the **Main Window** close button: either hiding to the **System Tray** or quitting the application.
_Avoid_: Exit policy, minimize rule

**Silent Startup**:
Launching **MiguDesktop** at Windows login directly into the **System Tray** without presenting the **Main Window**.
_Avoid_: Background boot, hidden launch

**Window Bounds**:
The persisted size, screen position, and maximized state of the **Main Window**, validated against currently connected displays on restore.
_Avoid_: Geometry, layout rect, window frame

**Auth Popup**:
A temporary in-app child window permitted for official Migu or third-party SSO sign-in flows so login completes within the shared web session.
_Avoid_: Login tab, OAuth dialog, external window

**Update Release**:
A versioned Windows NSIS installer package published on GitHub Releases, checked automatically at startup or manually on demand.
_Avoid_: Patch, build artifact, hotfix
