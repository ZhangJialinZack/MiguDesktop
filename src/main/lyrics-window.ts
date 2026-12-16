import { BrowserWindow, screen, type WebContents } from 'electron';
import {
  LYRICS_WINDOW_SIZE,
  TASKBAR_LYRICS_WIDTH,
} from '../shared/defaults';
import { IPC } from '../shared/ipc';
import type {
  LyricsSettings,
  LyricsState,
  LyricsSurface,
  PlaybackState,
  ScreenPoint,
  TaskbarLyricsAlign,
} from '../shared/types';
import { getBoundsDisplays } from './display';
import {
  resolveLyricsPosition,
  resolveTaskbarLyricsBounds,
} from './window-bounds';
import {
  Win32TaskbarIntegration,
  windowHandleFromBuffer,
} from './win32-taskbar';

export interface LyricsWindowOptions {
  preloadPath: string;
  htmlPath: string;
  getSurface: () => LyricsSurface;
  getPosition: () => ScreenPoint | null;
  savePosition: (position: ScreenPoint) => void;
  getTaskbarAlign: () => TaskbarLyricsAlign;
  getTaskbarOffsetX: () => number | null;
  saveTaskbarOffsetX: (offsetX: number) => void;
  getLocked: () => boolean;
  onCloseRequested: () => void;
  isQuitting: () => boolean;
}

const TASKBAR_FALLBACK_INTERVAL_MS = 500;
const DRAG_IDLE_TIMEOUT_MS = 15_000;

/**
 * Transparent, always-on-top Desktop Lyrics overlay supporting two built-in
 * surfaces with zero external binaries:
 * - `floating`: frosted-glass floating capsule (`520x116`)
 * - `taskbar`: compact transparent strip anchored over the Windows taskbar
 *   using Route A (WinEventHook + Z-order-aware HWND_TOPMOST bounce)
 *
 * On Windows, calling `setMenuBarVisibility` / `setMinimumSize` / `setMaximumSize`
 * on a `frame: false, transparent: true` window can disturb DWM frame state. We
 * avoid all of those calls and recreate the lightweight window when the surface
 * size changes.
 */
export class LyricsWindowController {
  private win: BrowserWindow | null = null;
  private windowSurface: LyricsSurface | null = null;
  private windowSize: { width: number; height: number } | null = null;
  private loaded = false;
  private pendingShow = false;
  private moveTimer: ReturnType<typeof setTimeout> | null = null;
  private fallbackTopmostTimer: ReturnType<typeof setInterval> | null = null;
  private taskbarSupportActive = false;
  private taskbarYielded = false;
  private taskbarMouseThrough = true;
  private readonly taskbarIntegration: Win32TaskbarIntegration;
  private applyingBounds = false;
  private displayListenerAttached = false;
  private recreating = false;
  private dragOrigin: {
    cursorX: number;
    cursorY: number;
    winX: number;
    winY: number;
  } | null = null;
  private dragTimeoutTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly onDisplayMetricsChanged = (): void => {
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) {
      this.syncLayout();
    }
  };

  constructor(private readonly options: LyricsWindowOptions) {
    this.taskbarIntegration = new Win32TaskbarIntegration({
      getHwnd: () => this.getNativeHandle(),
      isEnabled: () => this.isTaskbarSupportNeeded(),
      isDragging: () => this.dragOrigin !== null,
      onFullscreenChanged: (yielded) => {
        this.applyTaskbarFullscreenYield(yielded);
      },
    });
  }

  private ensureDisplayListener(): void {
    if (this.displayListenerAttached) return;
    this.displayListenerAttached = true;
    screen.on('display-metrics-changed', this.onDisplayMetricsChanged);
    screen.on('display-added', this.onDisplayMetricsChanged);
    screen.on('display-removed', this.onDisplayMetricsChanged);
  }

  private detachDisplayListener(): void {
    if (!this.displayListenerAttached) return;
    this.displayListenerAttached = false;
    screen.removeListener('display-metrics-changed', this.onDisplayMetricsChanged);
    screen.removeListener('display-added', this.onDisplayMetricsChanged);
    screen.removeListener('display-removed', this.onDisplayMetricsChanged);
  }

  private getNativeHandle(): bigint | null {
    if (!this.win || this.win.isDestroyed()) return null;
    try {
      return windowHandleFromBuffer(this.win.getNativeWindowHandle());
    } catch {
      return null;
    }
  }

  private isTaskbarSupportNeeded(): boolean {
    return (
      this.win !== null &&
      !this.win.isDestroyed() &&
      this.win.isVisible() &&
      this.options.getSurface() === 'taskbar'
    );
  }

  private applyTaskbarFullscreenYield(yielded: boolean): void {
    this.taskbarYielded = yielded;
    const win = this.win;
    if (!win || win.isDestroyed()) return;
    try {
      win.setOpacity(yielded ? 0 : 1);
    } catch {
      // Opacity is unavailable on a few exotic window managers.
    }
    if (yielded) {
      try {
        win.setAlwaysOnTop(false);
      } catch {
        // Ignore topmost lowering failure during fullscreen yield.
      }
      return;
    }
    if (this.taskbarSupportActive) this.enforceTopmost(win);
  }

  private computeTargetBounds(): {
    surface: LyricsSurface;
    x: number;
    y: number;
    width: number;
    height: number;
  } {
    const surface = this.options.getSurface();
    const displays = getBoundsDisplays();
    if (surface === 'taskbar') {
      const rect = resolveTaskbarLyricsBounds(
        displays,
        this.options.getTaskbarAlign(),
        this.options.getTaskbarOffsetX(),
        TASKBAR_LYRICS_WIDTH,
      );
      return { surface, ...rect };
    }
    const pos = resolveLyricsPosition(this.options.getPosition(), displays);
    return {
      surface,
      x: pos.x,
      y: pos.y,
      width: LYRICS_WINDOW_SIZE.width,
      height: LYRICS_WINDOW_SIZE.height,
    };
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win;
    this.ensureDisplayListener();

    const target = this.computeTargetBounds();
    const win = new BrowserWindow({
      x: target.x,
      y: target.y,
      width: target.width,
      height: target.height,
      frame: false,
      transparent: true,
      hasShadow: false,
      resizable: false,
      focusable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      title: '',
      webPreferences: {
        preload: this.options.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        spellcheck: false,
        backgroundThrottling: false,
      },
    });

    this.win = win;
    this.windowSurface = target.surface;
    this.windowSize = { width: target.width, height: target.height };
    this.loaded = false;
    this.enforceTopmost(win);

    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => {
      event.preventDefault();
    });

    const markLoadedAndReveal = (): void => {
      this.loaded = true;
      if (this.pendingShow && !win.isDestroyed() && !win.isVisible()) {
        this.reveal(win);
      }
    };
    win.once('ready-to-show', markLoadedAndReveal);
    win.webContents.once('did-finish-load', markLoadedAndReveal);

    win.on('move', () => {
      if (this.applyingBounds || this.dragOrigin !== null) return;
      this.schedulePositionSave(win);
    });
    win.on('close', (event) => {
      if (this.options.isQuitting() || this.recreating) return;
      event.preventDefault();
      this.hide();
      this.options.onCloseRequested();
    });
    win.on('closed', () => {
      if (this.win !== win) return;
      this.stopTaskbarKeepalive();
      this.clearDragTimeout();
      if (!this.recreating) this.detachDisplayListener();
      if (this.moveTimer !== null) {
        clearTimeout(this.moveTimer);
        this.moveTimer = null;
      }
      this.dragOrigin = null;
      this.win = null;
      this.windowSurface = null;
      this.windowSize = null;
      this.loaded = false;
      if (!this.recreating) this.pendingShow = false;
    });

    void win.loadFile(this.options.htmlPath).catch((error: unknown) => {
      console.warn('[MiguDesktop] Failed to load Lyrics Window:', error);
    });
    return win;
  }

  private recreateWindow(showAfter: boolean): void {
    const previous = this.win;
    this.stopTaskbarKeepalive();
    this.clearDragTimeout();
    if (this.moveTimer !== null) {
      clearTimeout(this.moveTimer);
      this.moveTimer = null;
    }
    this.dragOrigin = null;
    this.recreating = true;
    try {
      this.win = null;
      this.windowSurface = null;
      this.windowSize = null;
      this.loaded = false;
      if (previous && !previous.isDestroyed()) {
        previous.destroy();
      }
    } finally {
      this.recreating = false;
    }
    if (showAfter) this.show();
  }

  private enforceTopmost(win: BrowserWindow): void {
    if (win.isDestroyed()) return;
    if (this.taskbarYielded) return;
    try {
      win.setAlwaysOnTop(true, 'screen-saver', 1);
    } catch {
      try {
        win.setAlwaysOnTop(true, 'floating');
      } catch {
        win.setAlwaysOnTop(true);
      }
    }
    if (this.options.getSurface() === 'taskbar') {
      if (this.taskbarIntegration.hasNativeBackend()) {
        this.taskbarIntegration.reassertTopmostIfNeeded(true);
      } else {
        try {
          win.moveTop();
        } catch {
          // Ignore moveTop failures on unsupported window managers.
        }
      }
    }
  }

  private syncTaskbarKeepalive(): void {
    const needsKeepalive =
      this.win !== null &&
      !this.win.isDestroyed() &&
      this.win.isVisible() &&
      this.options.getSurface() === 'taskbar';

    if (needsKeepalive) {
      if (!this.taskbarSupportActive) this.startTaskbarSupport();
    } else if (this.taskbarSupportActive) {
      this.stopTaskbarKeepalive();
    }
  }

  private startTaskbarSupport(): void {
    this.taskbarSupportActive = true;
    if (this.taskbarYielded) {
      this.taskbarYielded = false;
      try {
        this.win?.setOpacity(1);
      } catch {
        // Ignore opacity restore failures.
      }
    }
    this.stopFallbackTopmost();
    const started = this.taskbarIntegration.start();
    if (!started) this.startFallbackTopmost();
  }

  private startFallbackTopmost(): void {
    if (this.fallbackTopmostTimer !== null) return;
    const tick = (): void => {
      const win = this.win;
      if (
        !win ||
        win.isDestroyed() ||
        !win.isVisible() ||
        this.options.getSurface() !== 'taskbar' ||
        this.taskbarYielded ||
        this.dragOrigin !== null
      ) {
        return;
      }
      this.enforceTopmost(win);
    };
    this.fallbackTopmostTimer = setInterval(tick, TASKBAR_FALLBACK_INTERVAL_MS);
    tick();
  }

  private stopFallbackTopmost(): void {
    if (this.fallbackTopmostTimer !== null) {
      clearInterval(this.fallbackTopmostTimer);
      this.fallbackTopmostTimer = null;
    }
  }

  private stopTaskbarKeepalive(): void {
    this.taskbarSupportActive = false;
    this.stopFallbackTopmost();
    this.taskbarIntegration.stop();
    if (this.taskbarYielded) {
      this.taskbarYielded = false;
      if (this.win && !this.win.isDestroyed()) {
        try {
          this.win.setOpacity(1);
          this.win.setAlwaysOnTop(true, 'screen-saver', 1);
        } catch {
          // Restoring opacity/topmost during teardown is best-effort.
        }
      }
    }
  }

  /** Full cleanup for app shutdown (before-quit / will-quit). */
  disposeTaskbarIntegration(): void {
    this.stopTaskbarKeepalive();
    this.taskbarIntegration.dispose();
  }

  private applyPositionOnly(win: BrowserWindow, x: number, y: number): void {
    if (win.isDestroyed()) return;
    const size = this.windowSize;
    this.applyingBounds = true;
    try {
      if (size) {
        win.setBounds(
          { x, y, width: size.width, height: size.height },
          false,
        );
      } else {
        win.setPosition(x, y, false);
      }
      this.enforceTopmost(win);
    } finally {
      setTimeout(() => {
        this.applyingBounds = false;
      }, 60);
    }
  }

  private applyLockedState(win: BrowserWindow, locked: boolean): void {
    if (win.isDestroyed()) return;
    try {
      if (locked) {
        win.setIgnoreMouseEvents(true, { forward: true });
        return;
      }
      if (
        this.options.getSurface() === 'taskbar' &&
        this.dragOrigin === null &&
        this.taskbarMouseThrough
      ) {
        win.setIgnoreMouseEvents(true, { forward: true });
      } else {
        win.setIgnoreMouseEvents(false);
      }
    } catch {
      // Ignore unsupported mouse pass-through states on unusual platforms.
    }
  }

  setMouseThrough(ignore: boolean): void {
    this.taskbarMouseThrough = ignore === true;
    if (!this.win || this.win.isDestroyed()) return;
    this.applyLockedState(this.win, this.options.getLocked());
  }

  private schedulePositionSave(win: BrowserWindow): void {
    if (this.moveTimer !== null) clearTimeout(this.moveTimer);
    this.moveTimer = setTimeout(() => {
      this.moveTimer = null;
      this.saveCurrentPosition(win);
    }, 220);
  }

  private saveCurrentPosition(win: BrowserWindow): void {
    if (win.isDestroyed()) return;
    const [x, y] = win.getPosition();
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    if (this.options.getSurface() === 'taskbar') {
      const snapped = resolveTaskbarLyricsBounds(
        getBoundsDisplays(),
        this.options.getTaskbarAlign(),
        x,
        TASKBAR_LYRICS_WIDTH,
      );
      if (Math.round(y) !== snapped.y || Math.round(x) !== snapped.x) {
        this.applyPositionOnly(win, snapped.x, snapped.y);
      }
      if (this.options.getTaskbarOffsetX() !== snapped.x) {
        this.options.saveTaskbarOffsetX(snapped.x);
      }
      return;
    }

    const point = { x: Math.round(x), y: Math.round(y) };
    const current = this.options.getPosition();
    if (current && current.x === point.x && current.y === point.y) return;
    if (!current) {
      const fallback = resolveLyricsPosition(null, getBoundsDisplays());
      if (fallback.x === point.x && fallback.y === point.y) return;
    }
    this.options.savePosition(point);
  }

  /** Persist a debounced lyrics position before quit / Windows logoff. */
  flushPendingPosition(): void {
    if (this.moveTimer === null) return;
    clearTimeout(this.moveTimer);
    this.moveTimer = null;
    if (this.win && !this.win.isDestroyed()) {
      this.saveCurrentPosition(this.win);
    }
  }

  private clearDragTimeout(): void {
    if (this.dragTimeoutTimer !== null) {
      clearTimeout(this.dragTimeoutTimer);
      this.dragTimeoutTimer = null;
    }
  }

  private scheduleDragTimeout(): void {
    this.clearDragTimeout();
    this.dragTimeoutTimer = setTimeout(() => {
      this.dragTimeoutTimer = null;
      if (!this.dragOrigin) return;
      // Pointer-up can be lost when the taskbar or Start Menu steals capture.
      // Clearing the drag state after idle time lets Win32 topmost recovery
      // and mouse pass-through resume instead of staying stuck forever.
      this.dragOrigin = null;
      this.taskbarMouseThrough = this.options.getSurface() === 'taskbar';
      if (this.win && !this.win.isDestroyed()) {
        this.saveCurrentPosition(this.win);
        this.applyLockedState(this.win, this.options.getLocked());
        if (this.taskbarSupportActive) this.enforceTopmost(this.win);
      }
    }, DRAG_IDLE_TIMEOUT_MS);
  }

  private reveal(win: BrowserWindow): void {
    if (win.isDestroyed()) return;
    this.pendingShow = false;
    const target = this.computeTargetBounds();
    this.applyPositionOnly(win, target.x, target.y);
    this.applyLockedState(win, this.options.getLocked());
    if (win.isMinimized()) win.restore();
    win.showInactive();
    this.enforceTopmost(win);
    this.syncTaskbarKeepalive();
  }

  show(): void {
    const target = this.computeTargetBounds();
    if (
      this.win &&
      !this.win.isDestroyed() &&
      (this.windowSurface !== target.surface ||
        this.windowSize?.width !== target.width ||
        this.windowSize?.height !== target.height)
    ) {
      this.recreateWindow(true);
      return;
    }
    const win = this.ensureWindow();
    this.pendingShow = true;
    this.applyPositionOnly(win, target.x, target.y);
    this.applyLockedState(win, this.options.getLocked());
    if (this.loaded) this.reveal(win);
  }

  hide(): void {
    this.pendingShow = false;
    this.clearDragTimeout();
    this.dragOrigin = null;
    this.stopTaskbarKeepalive();
    this.flushPendingPosition();
    if (this.win && !this.win.isDestroyed()) this.win.hide();
  }

  startDrag(): void {
    if (!this.win || this.win.isDestroyed() || this.options.getLocked()) return;
    if (this.moveTimer !== null) {
      clearTimeout(this.moveTimer);
      this.moveTimer = null;
    }
    const cursor = screen.getCursorScreenPoint();
    const [winX, winY] = this.win.getPosition();
    this.taskbarMouseThrough = false;
    this.clearDragTimeout();
    this.dragOrigin = {
      cursorX: cursor.x,
      cursorY: cursor.y,
      winX,
      winY,
    };
    this.scheduleDragTimeout();
    this.applyLockedState(this.win, false);
  }

  moveDrag(): void {
    if (
      !this.win ||
      this.win.isDestroyed() ||
      !this.dragOrigin ||
      this.options.getLocked()
    ) {
      return;
    }
    const cursor = screen.getCursorScreenPoint();
    const nextX = Math.round(
      this.dragOrigin.winX + (cursor.x - this.dragOrigin.cursorX),
    );
    const nextY = Math.round(
      this.dragOrigin.winY + (cursor.y - this.dragOrigin.cursorY),
    );

    this.applyingBounds = true;
    try {
      if (this.options.getSurface() === 'taskbar') {
        const snapped = resolveTaskbarLyricsBounds(
          getBoundsDisplays(),
          this.options.getTaskbarAlign(),
          nextX,
          TASKBAR_LYRICS_WIDTH,
        );
        const width = this.windowSize?.width ?? snapped.width;
        const height = this.windowSize?.height ?? snapped.height;
        this.win.setBounds(
          { x: snapped.x, y: snapped.y, width, height },
          false,
        );
      } else {
        const size = this.windowSize ?? LYRICS_WINDOW_SIZE;
        this.win.setBounds(
          { x: nextX, y: nextY, width: size.width, height: size.height },
          false,
        );
      }
    } finally {
      this.applyingBounds = false;
    }
    this.scheduleDragTimeout();
  }

  endDrag(): void {
    this.clearDragTimeout();
    if (!this.dragOrigin) return;
    this.dragOrigin = null;
    if (this.win && !this.win.isDestroyed()) {
      this.saveCurrentPosition(this.win);
    }
  }

  syncLayout(): void {
    if (!this.win || this.win.isDestroyed()) return;
    const target = this.computeTargetBounds();
    const sizeChanged =
      this.windowSurface !== target.surface ||
      this.windowSize?.width !== target.width ||
      this.windowSize?.height !== target.height;
    if (sizeChanged) {
      const shouldShow = this.win.isVisible() || this.pendingShow;
      this.recreateWindow(shouldShow);
      return;
    }
    this.applyPositionOnly(this.win, target.x, target.y);
    this.syncTaskbarKeepalive();
  }

  setLocked(locked: boolean): void {
    if (this.win && !this.win.isDestroyed()) {
      this.applyLockedState(this.win, locked);
    }
  }

  isVisible(): boolean {
    return (
      this.win !== null && !this.win.isDestroyed() && this.win.isVisible()
    );
  }

  getWebContents(): WebContents | null {
    if (!this.win || this.win.isDestroyed()) return null;
    return this.win.webContents;
  }

  isSender(webContents: WebContents): boolean {
    return (
      this.win !== null &&
      !this.win.isDestroyed() &&
      this.win.webContents === webContents
    );
  }

  private send(channel: string, payload: unknown): void {
    if (!this.win || this.win.isDestroyed()) return;
    try {
      this.win.webContents.send(channel, payload);
    } catch {
      // Renderer may be navigating/loading; it fetches a snapshot on mount.
    }
  }

  sendLyricsState(state: LyricsState): void {
    this.send(IPC.EventLyricsStateChanged, state);
  }

  sendPlayback(state: PlaybackState): void {
    this.send(IPC.EventPlaybackChanged, state);
  }

  sendSettings(settings: LyricsSettings): void {
    this.send(IPC.EventLyricsSettingsChanged, settings);
  }
}
