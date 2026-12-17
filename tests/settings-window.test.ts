import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

    center = vi.fn();
    focus = vi.fn();
    setMenu = vi.fn();
    setMenuBarVisibility = vi.fn();
    removeMenu = vi.fn();
    loadFile = vi.fn(() => Promise.resolve());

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
  }

  return {
    FakeBrowserWindow,
    screen: {
      getPrimaryDisplay: vi.fn(() => ({
        workAreaSize: { width: 1920, height: 1040 },
      })),
    },
  };
});

vi.mock('electron', () => ({
  BrowserWindow: mocks.FakeBrowserWindow,
  screen: mocks.screen,
}));

import { SettingsWindowController } from '../src/main/settings-window';

function setup() {
  const onHidden = vi.fn();
  const controller = new SettingsWindowController({
    preloadPath: 'settings-preload.js',
    htmlPath: 'settings.html',
    assetsDir: 'missing-assets',
    isQuitting: () => false,
    onHidden,
  });
  return { controller, onHidden };
}

describe('SettingsWindowController on-demand renderer lifecycle', () => {
  beforeEach(() => {
    mocks.FakeBrowserWindow.instances.length = 0;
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

  it('destroys the window on hide and notifies onHidden exactly once', () => {
    const { controller, onHidden } = setup();
    controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    expect(controller.isVisible()).toBe(true);

    controller.hide();
    expect(win.destroyed).toBe(true);
    expect(onHidden).toHaveBeenCalledTimes(1);
    controller.hide();
    expect(onHidden).toHaveBeenCalledTimes(1);

    controller.show();
    const win2 = mocks.FakeBrowserWindow.instances.at(-1)!;
    expect(win2).not.toBe(win);
    expect(win2.destroyed).toBe(false);
    controller.hide();
    expect(win2.destroyed).toBe(true);
    expect(onHidden).toHaveBeenCalledTimes(2);
  });

  it('lets a normal close event destroy the window and notifies once', () => {
    const { controller, onHidden } = setup();
    controller.show();
    const win = mocks.FakeBrowserWindow.instances.at(-1)!;
    win.emit('ready-to-show');
    win.close();
    expect(win.destroyed).toBe(true);
    expect(onHidden).toHaveBeenCalledTimes(1);
    controller.hide();
    expect(onHidden).toHaveBeenCalledTimes(1);
  });
});
