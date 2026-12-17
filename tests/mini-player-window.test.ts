import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createIdlePlaybackState } from '../src/shared/defaults';
import { IPC } from '../src/shared/ipc';
import type { PlaybackState } from '../src/shared/types';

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
    readonly listeners = new Map<string, Set<(...args: unknown[]) => void>>();
    visible = false;
    destroyed = false;
    position = { x: 0, y: 0 };

    constructor(options: Record<string, unknown>) {
      this.options = options;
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

    show(): void {
      if (!this.destroyed) this.visible = true;
    }

    hide(): void {
      this.visible = false;
    }

    destroy(): void {
      if (this.destroyed) return;
      this.destroyed = true;
      this.visible = false;
      this.emit('closed');
    }

    close(): void {
      if (this.destroyed) return;
      const event = {
        defaultPrevented: false,
        preventDefault(): void {
          this.defaultPrevented = true;
        },
      };
      this.emit('close', event);
      if (!event.defaultPrevented) this.destroy();
    }

    focus = vi.fn();
    setMenu = vi.fn();
    setMenuBarVisibility = vi.fn();
    removeMenu = vi.fn();
    setAlwaysOnTop = vi.fn();
    isMinimized = vi.fn(() => false);
    restore = vi.fn();
    loadFile = vi.fn(() => Promise.resolve());
    setPosition = vi.fn((x: number, y: number) => {
      this.position = { x, y };
    });
    getPosition(): [number, number] {
      return [this.position.x, this.position.y];
    }
  }

  return {
    FakeBrowserWindow,
    getBoundsDisplays: vi.fn(() => [
      {
        id: 1,
        primary: true,
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workArea: { x: 0, y: 0, width: 1920, height: 1040 },
      },
    ]),
  };
});

vi.mock('electron', () => ({
  BrowserWindow: mocks.FakeBrowserWindow,
}));
vi.mock('../src/main/display', () => ({
  getBoundsDisplays: mocks.getBoundsDisplays,
}));

import { MiniPlayerController } from '../src/main/mini-player-window';

function setup(options: { idleDestroyDelayMs?: number } = {}) {
  const controller = new MiniPlayerController({
    preloadPath: 'mini-player-preload.js',
    htmlPath: 'mini.html',
    getPosition: () => null,
    savePosition: vi.fn(),
    isQuitting: () => false,
    ...(options.idleDestroyDelayMs !== undefined
      ? { idleDestroyDelayMs: options.idleDestroyDelayMs }
      : {}),
  });
  return { controller };
}

function playback(title: string): PlaybackState {
  return {
    ...createIdlePlaybackState(),
    title,
    artist: 'artist',
    canControl: true,
  };
}

describe('MiniPlayerController on-demand renderer lifecycle', () => {
  beforeEach(() => {
    mocks.FakeBrowserWindow.instances.length = 0;
    mocks.getBoundsDisplays.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses Chromium default backgroundThrottling (not disabled)', () => {
    const { controller } = setup();
    controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    const webPreferences = win.options.webPreferences as Record<
      string,
      unknown
    >;
    expect(webPreferences.backgroundThrottling).not.toBe(false);
    expect('backgroundThrottling' in webPreferences).toBe(false);
  });

  it('skips playback IPC while hidden and pushes the latest state on reveal', () => {
    const { controller } = setup();
    controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    expect(win.isVisible()).toBe(true);
    win.webContents.sent.length = 0;

    const visibleState = playback('visible');
    controller.sendPlayback(visibleState);
    expect(win.webContents.sent).toEqual([
      { channel: IPC.EventPlaybackChanged, payload: visibleState },
    ]);

    controller.hide();
    win.webContents.sent.length = 0;
    const hiddenState = playback('hidden');
    controller.sendPlayback(hiddenState);
    expect(win.webContents.sent).toHaveLength(0);
    expect(controller.getLastPlayback()).toEqual(hiddenState);

    controller.show();
    expect(win.isVisible()).toBe(true);
    expect(win.webContents.sent).toEqual([
      { channel: IPC.EventPlaybackChanged, payload: hiddenState },
    ]);
  });

  it('destroys the hidden window after 30s idle and recreates on next show', () => {
    vi.useFakeTimers();
    const { controller } = setup();
    controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    controller.hide();
    expect(win.destroyed).toBe(false);
    vi.advanceTimersByTime(29_999);
    expect(win.destroyed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(win.destroyed).toBe(true);
    expect(controller.getWebContents()).toBeNull();

    controller.show();
    const win2 = mocks.FakeBrowserWindow.instances.at(-1)!;
    expect(win2).not.toBe(win);
    expect(win2.destroyed).toBe(false);
  });

  it('cancels idle destruction when shown or focused within 30s', () => {
    vi.useFakeTimers();
    const { controller } = setup();
    controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    controller.hide();
    vi.advanceTimersByTime(20_000);
    controller.focusOrShow();
    expect(win.isVisible()).toBe(true);
    vi.advanceTimersByTime(30_000);
    expect(win.destroyed).toBe(false);

    controller.hide();
    vi.advanceTimersByTime(10_000);
    controller.show();
    vi.advanceTimersByTime(30_000);
    expect(win.destroyed).toBe(false);
  });

  it('honors idleDestroyDelayMs option override', () => {
    vi.useFakeTimers();
    const { controller } = setup({ idleDestroyDelayMs: 50 });
    controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    controller.hide();
    vi.advanceTimersByTime(49);
    expect(win.destroyed).toBe(false);
    vi.advanceTimersByTime(1);
    expect(win.destroyed).toBe(true);
  });
});
