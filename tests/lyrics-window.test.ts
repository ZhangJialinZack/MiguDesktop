import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultLyricsSettings,
  createIdleLyricsState,
  createIdlePlaybackState,
} from '../src/shared/defaults';
import type { LyricsSurface, ScreenPoint } from '../src/shared/types';

const mocks = vi.hoisted(() => {
  class FakeWebContents {
    sent: Array<{ channel: string; payload: unknown }> = [];
    setWindowOpenHandler = vi.fn();
    once = vi.fn();
    on = vi.fn();
    send = vi.fn((channel: string, payload: unknown) => {
      this.sent.push({ channel, payload });
    });
  }

  class FakeBrowserWindow {
    static instances: FakeBrowserWindow[] = [];
    readonly webContents = new FakeWebContents();
    readonly options: Record<string, unknown>;
    readonly boundsCalls: Array<{ x: number; y: number; width: number; height: number }> = [];
    readonly listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    bounds: { x: number; y: number; width: number; height: number };
    visible = false;
    destroyed = false;
    ignoreMouseEvents = false;
    alwaysOnTop = false;
    opacity = 1;
    enabled = true;
    enabledCalls: boolean[] = [];
    messageHooks = new Map<number, () => void>();

    constructor(options: Record<string, unknown>) {
      this.options = options;
      const x = typeof options.x === 'number' ? options.x : 0;
      const y = typeof options.y === 'number' ? options.y : 0;
      const width = typeof options.width === 'number' ? options.width : 0;
      const height = typeof options.height === 'number' ? options.height : 0;
      this.bounds = { x, y, width, height };
      FakeBrowserWindow.instances.push(this);
    }

    on(event: string, listener: (...args: unknown[]) => void): this {
      const set = this.listeners.get(event) ?? new Set();
      set.add(listener);
      this.listeners.set(event, set);
      return this;
    }

    once(event: string, listener: (...args: unknown[]) => void): this {
      const wrapper = (...args: unknown[]): void => {
        this.listeners.get(event)?.delete(wrapper);
        listener(...args);
      };
      return this.on(event, wrapper);
    }

    emit(event: string, ...args: unknown[]): void {
      for (const listener of [...(this.listeners.get(event) ?? [])]) {
        listener(...args);
      }
    }

    isDestroyed(): boolean {
      return this.destroyed;
    }

    isVisible(): boolean {
      return this.visible && !this.destroyed;
    }

    showInactive = vi.fn(() => {
      this.visible = true;
    });

    hide(): void {
      this.visible = false;
    }

    destroy(): void {
      if (this.destroyed) return;
      this.destroyed = true;
      this.visible = false;
      this.emit('closed');
    }

    loadFile = vi.fn(() => Promise.resolve());
    setBounds = vi.fn(
      (bounds: { x: number; y: number; width: number; height: number }) => {
        this.bounds = { ...bounds };
        this.boundsCalls.push({ ...bounds });
      },
    );
    setPosition = vi.fn((x: number, y: number) => {
      this.bounds = { ...this.bounds, x, y };
    });
    getPosition(): [number, number] {
      return [this.bounds.x, this.bounds.y];
    }
    setIgnoreMouseEvents = vi.fn((ignore: boolean) => {
      this.ignoreMouseEvents = ignore;
    });
    setAlwaysOnTop = vi.fn((value: boolean) => {
      this.alwaysOnTop = value;
    });
    moveTop = vi.fn();
    setOpacity = vi.fn((value: number) => {
      this.opacity = value;
    });
    setEnabled = vi.fn((value: boolean) => {
      this.enabled = value;
      this.enabledCalls.push(value);
    });
    hookWindowMessage = vi.fn((message: number, callback: () => void) => {
      this.messageHooks.set(message, callback);
    });
    emitWindowMessage(message: number): void {
      this.messageHooks.get(message)?.();
    }
    isMinimized = vi.fn(() => false);
    restore = vi.fn();
    getNativeWindowHandle(): Buffer {
      const buffer = Buffer.alloc(8);
      buffer.writeBigUInt64LE(0x10n, 0);
      return buffer;
    }
  }

  class FakeTaskbarIntegration {
    static instances: FakeTaskbarIntegration[] = [];
    start = vi.fn(() => true);
    stop = vi.fn();
    dispose = vi.fn();
    hasNativeBackend = vi.fn(() => true);
    reassertTopmostIfNeeded = vi.fn(() => true);
    ensureAboveTaskbar = vi.fn(() => true);
    ensureAttached = vi.fn(() => true);
    ensureRenderWidgetVisible = vi.fn(() => true);
    getTrayNotifyRect = vi.fn(
      (): { x: number; y: number; width: number; height: number } | null =>
        null,
    );
    getTaskbarTheme = vi.fn(() => null);
    readonly options: unknown;

    constructor(options: unknown) {
      this.options = options;
      FakeTaskbarIntegration.instances.push(this);
    }
  }

  return {
    FakeBrowserWindow,
    FakeTaskbarIntegration,
    getBoundsDisplays: vi.fn(),
    screen: {
      getCursorScreenPoint: vi.fn(() => ({ x: 100, y: 100 })),
      screenToDipRect: vi.fn(
        (_window: unknown, rect: { x: number; y: number; width: number; height: number }) => ({
          ...rect,
        }),
      ),
      on: vi.fn(),
      removeListener: vi.fn(),
    },
  };
});

vi.mock('electron', () => ({
  BrowserWindow: mocks.FakeBrowserWindow,
  screen: mocks.screen,
}));
vi.mock('../src/main/display', () => ({
  getBoundsDisplays: mocks.getBoundsDisplays,
}));
vi.mock('../src/main/win32-taskbar', () => ({
  Win32TaskbarIntegration: mocks.FakeTaskbarIntegration,
  windowHandleFromBuffer: () => 0x10n,
}));

import { LyricsWindowController } from '../src/main/lyrics-window';

const displays = [
  {
    id: 1,
    primary: true,
    bounds: { x: 0, y: 0, width: 1920, height: 1080 },
    workArea: { x: 0, y: 0, width: 1920, height: 1040 },
  },
];

function setup(initial: {
  surface?: LyricsSurface;
  position?: ScreenPoint | null;
  locked?: boolean;
  taskbarAlign?: 'left' | 'right';
  idleDestroyDelayMs?: number;
} = {}) {
  const state = {
    surface: initial.surface ?? 'floating',
    position: initial.position ?? { x: 900, y: 800 },
    locked: initial.locked ?? false,
  };
  const savePosition = vi.fn();
  const saveTaskbarOffsetX = vi.fn();
  const onCloseRequested = vi.fn();
  const controller = new LyricsWindowController({
    preloadPath: 'preload.js',
    htmlPath: 'index.html',
    getSurface: () => state.surface,
    getPosition: () => state.position,
    savePosition,
    getTaskbarAlign: () => initial.taskbarAlign ?? 'left',
    getTaskbarOffsetX: () => null,
    saveTaskbarOffsetX,
    getLocked: () => state.locked,
    onCloseRequested,
    isQuitting: () => false,
    ...(initial.idleDestroyDelayMs !== undefined
      ? { idleDestroyDelayMs: initial.idleDestroyDelayMs }
      : {}),
  });
  return {
    controller,
    state,
    savePosition,
    saveTaskbarOffsetX,
    onCloseRequested,
  };
}

describe('LyricsWindowController position timer and drag caches', () => {
  beforeEach(() => {
    mocks.FakeBrowserWindow.instances.length = 0;
    mocks.FakeTaskbarIntegration.instances.length = 0;
    mocks.getBoundsDisplays.mockReset();
    mocks.getBoundsDisplays.mockReturnValue(displays);
    mocks.screen.getCursorScreenPoint.mockReset();
    mocks.screen.getCursorScreenPoint.mockReturnValue({ x: 100, y: 100 });
    mocks.screen.screenToDipRect.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('clears the previous applying-bounds timer instead of racing consecutive position updates', () => {
    vi.useFakeTimers();
    const ctx = setup();
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    expect(vi.getTimerCount()).toBe(1);

    vi.advanceTimersByTime(30);
    ctx.controller.syncLayout();
    expect(vi.getTimerCount()).toBe(1);

    // At t=70ms the first (cancelled) timer would have cleared applyingBounds
    // at t=60ms and allowed this move event to schedule a save.
    vi.advanceTimersByTime(40);
    ctx.state.position = { x: 5, y: 5 };
    win.emit('move');
    vi.advanceTimersByTime(300);
    expect(ctx.savePosition).not.toHaveBeenCalled();

    win.emit('move');
    vi.advanceTimersByTime(221);
    expect(ctx.savePosition).toHaveBeenCalledTimes(1);

    ctx.controller.hide();
    // hide() leaves only the 30s idle-destroy timer armed.
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(30_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the applying-bounds timer when the window closes', () => {
    vi.useFakeTimers();
    const ctx = setup();
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    expect(vi.getTimerCount()).toBe(1);
    win.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('caches display geometry from startDrag through moveDrag and refreshes on a new drag', () => {
    const ctx = setup({ surface: 'taskbar' });
    ctx.controller.show();
    mocks.getBoundsDisplays.mockClear();

    ctx.controller.startDrag();
    expect(mocks.getBoundsDisplays).toHaveBeenCalledTimes(1);
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    const boundsBefore = win.boundsCalls.length;
    for (let i = 0; i < 6; i += 1) {
      mocks.screen.getCursorScreenPoint.mockReturnValue({ x: 200 + i * 30, y: 100 });
      ctx.controller.moveDrag();
    }
    expect(mocks.getBoundsDisplays).toHaveBeenCalledTimes(1);
    expect(win.boundsCalls.length).toBeGreaterThan(boundsBefore);
    expect(mocks.screen.getCursorScreenPoint).toHaveBeenCalled();

    ctx.controller.endDrag();
    mocks.getBoundsDisplays.mockClear();
    ctx.controller.startDrag();
    expect(mocks.getBoundsDisplays).toHaveBeenCalledTimes(1);
    ctx.controller.hide();
    mocks.getBoundsDisplays.mockClear();
    ctx.controller.moveDrag();
    expect(win.boundsCalls.length).toBeGreaterThan(boundsBefore);
    // hide() cleared dragOrigin; moveDrag no longer updates bounds.
    const boundsAfterHide = win.boundsCalls.length;
    ctx.controller.moveDrag();
    expect(win.boundsCalls.length).toBe(boundsAfterHide);
  });

  it('releases cached drag displays after the idle timeout', () => {
    vi.useFakeTimers();
    const ctx = setup({ surface: 'taskbar' });
    ctx.controller.show();
    mocks.getBoundsDisplays.mockClear();
    ctx.controller.startDrag();
    expect(mocks.getBoundsDisplays).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_001);
    mocks.getBoundsDisplays.mockClear();
    ctx.controller.startDrag();
    expect(mocks.getBoundsDisplays).toHaveBeenCalledTimes(1);
    ctx.controller.hide();
  });
});

describe('LyricsWindowController Part A/B taskbar and idle lifecycle', () => {
  beforeEach(() => {
    mocks.FakeBrowserWindow.instances.length = 0;
    mocks.FakeTaskbarIntegration.instances.length = 0;
    mocks.getBoundsDisplays.mockReset();
    mocks.getBoundsDisplays.mockReturnValue(displays);
    mocks.screen.getCursorScreenPoint.mockReset();
    mocks.screen.getCursorScreenPoint.mockReturnValue({ x: 100, y: 100 });
    mocks.screen.screenToDipRect.mockClear();
    mocks.screen.screenToDipRect.mockImplementation(
      (
        _window: unknown,
        rect: { x: number; y: number; width: number; height: number },
      ) => ({ ...rect }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('re-asserts above taskbar immediately and after 80ms when unlocking', () => {
    vi.useFakeTimers();
    const ctx = setup({ surface: 'taskbar' });
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    expect(win.isVisible()).toBe(true);
    const integration = mocks.FakeTaskbarIntegration.instances.at(-1)!;
    integration.ensureAboveTaskbar.mockClear();
    integration.ensureRenderWidgetVisible.mockClear();

    ctx.controller.setLocked(false);
    expect(integration.ensureAboveTaskbar).toHaveBeenCalledTimes(1);
    expect(integration.ensureRenderWidgetVisible).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(79);
    expect(integration.ensureAboveTaskbar).toHaveBeenCalledTimes(1);
    expect(integration.ensureRenderWidgetVisible).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(integration.ensureAboveTaskbar).toHaveBeenCalledTimes(2);
    expect(integration.ensureRenderWidgetVisible).toHaveBeenCalledTimes(2);
    ctx.controller.hide();
  });

  it('destroys hidden lyrics window after 30s idle without onCloseRequested', () => {
    vi.useFakeTimers();
    const ctx = setup({ idleDestroyDelayMs: 30_000 });
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    ctx.controller.hide();
    expect(win.destroyed).toBe(false);
    vi.advanceTimersByTime(29_999);
    expect(win.destroyed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(win.destroyed).toBe(true);
    expect(ctx.onCloseRequested).not.toHaveBeenCalled();
    expect(ctx.controller.isVisible()).toBe(false);
    expect(ctx.controller.getWebContents()).toBeNull();
  });

  it('cancels the idle destroy timer when shown again within 30s', () => {
    vi.useFakeTimers();
    const ctx = setup({ idleDestroyDelayMs: 30_000 });
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    ctx.controller.hide();
    vi.advanceTimersByTime(20_000);
    ctx.controller.show();
    expect(win.isVisible()).toBe(true);
    expect(win.destroyed).toBe(false);
    vi.advanceTimersByTime(30_000);
    expect(win.destroyed).toBe(false);
    ctx.controller.hide();
  });

  it('skips renderer IPC while hidden and resumes after show/reveal', () => {
    vi.useFakeTimers();
    const ctx = setup({ surface: 'taskbar' });
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    expect(win.isVisible()).toBe(true);
    win.webContents.sent.length = 0;

    const lyrics = createIdleLyricsState();
    const playback = createIdlePlaybackState();
    const settings = createDefaultLyricsSettings();

    ctx.controller.sendLyricsState(lyrics);
    ctx.controller.sendPlayback(playback);
    ctx.controller.sendSettings(settings);
    expect(win.webContents.sent).toHaveLength(3);

    ctx.controller.hide();
    win.webContents.sent.length = 0;
    ctx.controller.sendLyricsState(lyrics);
    ctx.controller.sendPlayback(playback);
    ctx.controller.sendSettings(settings);
    expect(win.webContents.sent).toHaveLength(0);

    // show() -> reveal() makes the reused window visible before next sends.
    ctx.controller.show();
    expect(win.isVisible()).toBe(true);
    win.webContents.sent.length = 0;
    ctx.controller.sendLyricsState(lyrics);
    ctx.controller.sendPlayback(playback);
    ctx.controller.sendSettings(settings);
    expect(win.webContents.sent).toHaveLength(3);
    ctx.controller.hide();
  });

  it('restores render widget visibility and mouse forwarding after hide -> show reuse', () => {
    vi.useFakeTimers();
    const ctx = setup({ surface: 'taskbar' });
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    const integration = mocks.FakeTaskbarIntegration.instances.at(-1)!;

    // Simulate a custom mouse-through state before hiding; hide() must reset
    // it to the clean taskbar default (true).
    ctx.controller.setMouseThrough(false);
    ctx.controller.hide();
    win.showInactive.mockClear();
    win.setIgnoreMouseEvents.mockClear();
    integration.ensureRenderWidgetVisible.mockClear();

    ctx.controller.show();
    expect(win.isVisible()).toBe(true);
    expect(win.destroyed).toBe(false);
    expect(win.showInactive).toHaveBeenCalledTimes(1);
    expect(integration.ensureRenderWidgetVisible).toHaveBeenCalledTimes(1);
    expect(win.setIgnoreMouseEvents.mock.calls).toEqual([
      [false],
      [true, { forward: true }],
    ]);

    const showOrder = win.showInactive.mock.invocationCallOrder[0]!;
    const renderWidgetOrder =
      integration.ensureRenderWidgetVisible.mock.invocationCallOrder[0]!;
    const mouseOffOrder =
      win.setIgnoreMouseEvents.mock.invocationCallOrder[0]!;
    const mouseOnOrder =
      win.setIgnoreMouseEvents.mock.invocationCallOrder[1]!;
    expect(renderWidgetOrder).toBeGreaterThan(showOrder);
    expect(mouseOffOrder).toBeGreaterThan(renderWidgetOrder);
    expect(mouseOnOrder).toBeGreaterThan(mouseOffOrder);
    ctx.controller.hide();
  });

  it('restores render widget visibility for floating hide -> show reuse too', () => {
    vi.useFakeTimers();
    const ctx = setup({ surface: 'floating' });
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    const integration = mocks.FakeTaskbarIntegration.instances.at(-1)!;
    ctx.controller.hide();
    win.showInactive.mockClear();
    integration.ensureRenderWidgetVisible.mockClear();

    ctx.controller.show();
    expect(win.showInactive).toHaveBeenCalledTimes(1);
    expect(integration.ensureRenderWidgetVisible).toHaveBeenCalledTimes(1);
    expect(
      integration.ensureRenderWidgetVisible.mock.invocationCallOrder[0],
    ).toBeGreaterThan(win.showInactive.mock.invocationCallOrder[0]!);
    ctx.controller.hide();
  });

  it('aligns right taskbar lyrics left of TrayNotifyWnd and clamps dragging', ({ onTestFinished }) => {
    // The real controller only queries TrayNotifyWnd on Windows.
    vi.stubGlobal('process', Object.create(process, { platform: { value: 'win32' } }));
    onTestFinished(() => { vi.unstubAllGlobals(); });
    const ctx = setup({ surface: 'taskbar', taskbarAlign: 'right' });
    const integration = mocks.FakeTaskbarIntegration.instances.at(-1)!;
    integration.getTrayNotifyRect.mockReturnValue({
      x: 1700,
      y: 1040,
      width: 100,
      height: 40,
    });
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    // 1700 - 12 DIP margin - 300 width = 1388.
    expect(win.options.x).toBe(1388);
    expect(win.options.width).toBe(300);

    ctx.controller.startDrag();
    mocks.screen.getCursorScreenPoint.mockReturnValue({ x: 1500, y: 100 });
    ctx.controller.moveDrag();
    expect(win.bounds.x).toBe(1388);
    ctx.controller.endDrag();
    ctx.controller.hide();
  });

  it('suppresses WM_INITMENU on the taskbar surface and re-enables the window', async () => {
    if (process.platform !== 'win32') return;
    const ctx = setup({ surface: 'taskbar' });
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    expect(win.hookWindowMessage).toHaveBeenCalledWith(
      0x0116,
      expect.any(Function),
    );
    win.emitWindowMessage(0x0116);
    expect(win.enabled).toBe(false);
    expect(win.enabledCalls).toEqual([false]);
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(win.enabled).toBe(true);
    expect(win.enabledCalls).toEqual([false, true]);
    ctx.controller.hide();
  });

  it('does not hook WM_INITMENU for the floating surface', () => {
    const ctx = setup({ surface: 'floating' });
    ctx.controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    expect(win.hookWindowMessage).not.toHaveBeenCalled();
    ctx.controller.hide();
  });
});
