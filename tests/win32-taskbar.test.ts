import { describe, expect, it, vi } from 'vitest';
import {
  HWND_NOTOPMOST,
  HWND_TOPMOST,
  SWP_NOACTIVATE,
  SWP_NOMOVE,
  SWP_NOSIZE,
  Win32TaskbarIntegration,
  createKoffiWin32Native,
  isFullscreenForegroundWindow,
  windowHandleFromBuffer,
  type NativeWinEventHook,
  type PhysicalRect,
  type Win32TaskbarNative,
} from '../src/main/win32-taskbar';

const monitorRect: PhysicalRect = {
  x: 0,
  y: 0,
  width: 1920,
  height: 1080,
};

class FakeWin32Native implements Win32TaskbarNative {
  hwnd = 0x10n;
  trayHwnd: bigint | null = 0x20n;
  /** Windows ordered from top-most to bottom-most above `hwnd`. */
  windowsAboveHwnd: bigint[] = [];
  foreground: bigint | null = null;
  foregroundClass = '';
  foregroundRect: PhysicalRect | null = null;
  foregroundVisible = true;
  foregroundMonitorRect: PhysicalRect | null = monitorRect;
  positions: Array<{
    hwnd: bigint;
    after: bigint | null;
    x: number;
    y: number;
    width: number;
    height: number;
    flags: number;
  }> = [];
  hookCallback: ((event: number, hwnd: bigint | null) => void) | null = null;
  hookDisposed = 0;
  hookCreated = 0;

  findShellTrayWindow(): bigint | null {
    return this.trayHwnd;
  }

  getWindowAbove(hwnd: bigint): bigint | null {
    if (hwnd === this.hwnd) {
      return this.windowsAboveHwnd.at(-1) ?? null;
    }
    const idx = this.windowsAboveHwnd.indexOf(hwnd);
    if (idx > 0) return this.windowsAboveHwnd[idx - 1] ?? null;
    return null;
  }

  getWindowRect(hwnd: bigint): PhysicalRect | null {
    if (hwnd === this.foreground) return this.foregroundRect;
    return null;
  }

  isWindowVisible(hwnd: bigint): boolean {
    if (hwnd === this.foreground) return this.foregroundVisible;
    return true;
  }

  setWindowPos(
    hwnd: bigint,
    after: bigint | null,
    x: number,
    y: number,
    width: number,
    height: number,
    flags: number,
  ): boolean {
    this.positions.push({ hwnd, after, x, y, width, height, flags });
    return true;
  }

  createWinEventHook(
    callback: (event: number, hwnd: bigint | null) => void,
  ): NativeWinEventHook | null {
    this.hookCreated += 1;
    this.hookCallback = callback;
    return {
      dispose: () => {
        this.hookDisposed += 1;
        this.hookCallback = null;
      },
    };
  }

  emitEvent(event: number, hwnd: bigint | null = null): void {
    this.hookCallback?.(event, hwnd);
  }

  getForegroundWindow(): bigint | null {
    return this.foreground;
  }

  getClassName(hwnd: bigint): string {
    return hwnd === this.foreground ? this.foregroundClass : '';
  }

  getMonitorRect(hwnd: bigint): PhysicalRect | null {
    return hwnd === this.foreground ? this.foregroundMonitorRect : null;
  }
}

describe('Win32 taskbar pure helpers', () => {
  it('converts Electron native window handle buffers to BigInt pointers', () => {
    const buffer64 = Buffer.alloc(8);
    buffer64.writeBigUInt64LE(0x1234567890abcdefn, 0);
    expect(windowHandleFromBuffer(buffer64)).toBe(0x1234567890abcdefn);

    const buffer32 = Buffer.alloc(4);
    buffer32.writeUInt32LE(0x1234, 0);
    expect(windowHandleFromBuffer(buffer32)).toBe(0x1234n);
    expect(windowHandleFromBuffer(Buffer.alloc(8))).toBeNull();
    expect(windowHandleFromBuffer(null)).toBeNull();
  });

  it('detects real fullscreen foreground windows but ignores shell/desktop windows', () => {
    const fullscreen: PhysicalRect = { ...monitorRect };
    expect(
      isFullscreenForegroundWindow({
        hwnd: 0x55n,
        ownHwnd: 0x10n,
        className: 'Chrome_WidgetWin_1',
        visible: true,
        windowRect: fullscreen,
        monitorRect,
      }),
    ).toBe(true);
    for (const shellClass of [
      'Progman',
      'WorkerW',
      'Shell_TrayWnd',
      'Shell_SecondaryTrayWnd',
      'Windows.UI.Core.CoreWindow',
    ]) {
      expect(
        isFullscreenForegroundWindow({
          hwnd: 0x55n,
          ownHwnd: 0x10n,
          className: shellClass,
          visible: true,
          windowRect: fullscreen,
          monitorRect,
        }),
      ).toBe(false);
    }
    expect(
      isFullscreenForegroundWindow({
        hwnd: 0x10n,
        ownHwnd: 0x10n,
        className: 'Chrome_WidgetWin_1',
        visible: true,
        windowRect: fullscreen,
        monitorRect,
      }),
    ).toBe(false);
    expect(
      isFullscreenForegroundWindow({
        hwnd: 0x55n,
        ownHwnd: 0x10n,
        className: 'Chrome_WidgetWin_1',
        visible: false,
        windowRect: fullscreen,
        monitorRect,
      }),
    ).toBe(false);
    expect(
      isFullscreenForegroundWindow({
        hwnd: 0x55n,
        ownHwnd: 0x10n,
        className: 'Chrome_WidgetWin_1',
        visible: true,
        windowRect: { x: 0, y: 0, width: 1280, height: 800 },
        monitorRect,
      }),
    ).toBe(false);
  });
});

describe('Win32TaskbarIntegration (Route A)', () => {
  it('bounces NOTOPMOST -> TOPMOST on foreground change, ignores own-hwnd events, and skips idle ticks when above Shell_TrayWnd', () => {
    const native = new FakeWin32Native();
    let dragging = false;
    const onFullscreenChanged = vi.fn();
    const integration = new Win32TaskbarIntegration({
      native,
      getHwnd: () => 0x10n,
      isEnabled: () => true,
      isDragging: () => dragging,
      onFullscreenChanged,
      keepaliveIntervalMs: 60_000,
    });

    expect(integration.start()).toBe(true);
    expect(native.hookCreated).toBe(1);
    // Initial forced bounce on start (NOTOPMOST -> TOPMOST).
    expect(native.positions).toHaveLength(2);
    expect(native.positions[0]?.after).toBe(HWND_NOTOPMOST);
    expect(native.positions[1]).toMatchObject({
      hwnd: 0x10n,
      after: HWND_TOPMOST,
      flags: SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
    });

    // Already above Shell_TrayWnd -> non-forced keepalive is a no-op.
    native.windowsAboveHwnd = [];
    expect(integration.isAboveShellTray(0x10n)).toBe(true);
    expect(integration.reassertTopmostIfNeeded(false)).toBe(false);
    expect(native.positions).toHaveLength(2);

    // Events originating from the lyrics window itself (e.g. pointer capture)
    // are ignored so clicks and drags are never disturbed.
    native.emitEvent(0x0008, 0x10n);
    expect(native.positions).toHaveLength(2);

    // Foreground change (including returning to app's own Main Window after
    // closing Win11 Start Menu) triggers a NOTOPMOST -> TOPMOST bounce.
    native.windowsAboveHwnd = [0x20n];
    expect(integration.isAboveShellTray(0x10n)).toBe(false);
    native.emitEvent(0x0003, 0x99n);
    expect(native.positions).toHaveLength(4);
    expect(native.positions[2]?.after).toBe(HWND_NOTOPMOST);
    expect(native.positions[3]?.after).toBe(HWND_TOPMOST);
    expect(native.positions[3]?.flags).toBe(
      SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
    );

    // Never interfere while the user is actively dragging.
    dragging = true;
    expect(integration.reassertTopmostIfNeeded(true)).toBe(false);
    expect(native.positions).toHaveLength(4);
    dragging = false;

    // Fullscreen non-shell foreground window yields and pauses reasserts.
    native.foreground = 0x99n;
    native.foregroundClass = 'Chrome_WidgetWin_1';
    native.foregroundRect = { ...monitorRect };
    expect(integration.refreshFullscreenState()).toBe(true);
    expect(onFullscreenChanged).toHaveBeenLastCalledWith(true);
    expect(integration.reassertTopmostIfNeeded(true)).toBe(false);
    expect(native.positions).toHaveLength(4);

    // Exiting fullscreen restores and bounces back above taskbar.
    native.foregroundClass = 'Shell_TrayWnd';
    expect(integration.refreshFullscreenState()).toBe(false);
    expect(onFullscreenChanged).toHaveBeenLastCalledWith(false);
    expect(native.positions.length).toBeGreaterThan(4);

    integration.dispose();
    expect(native.hookDisposed).toBe(1);
    expect(integration.isActive()).toBe(false);
  });

  it('returns false safely when koffi/native backend is unavailable', () => {
    const integration = new Win32TaskbarIntegration({
      native: null,
      getHwnd: () => 0x10n,
      isEnabled: () => true,
      keepaliveIntervalMs: 60_000,
    });
    expect(integration.hasNativeBackend()).toBe(false);
    expect(integration.start()).toBe(false);
    expect(integration.reassertTopmostIfNeeded(true)).toBe(false);
    expect(integration.isAboveShellTray(0x10n)).toBeNull();
    expect(() => integration.dispose()).not.toThrow();
  });
});

describe('createKoffiWin32Native WinEvent hook cleanup', () => {
  function createFakeKoffi(unhookResult: boolean): {
    module: unknown;
    unregister: ReturnType<typeof vi.fn>;
    unhookCalls: () => number;
  } {
    let unhookCalls = 0;
    const unregister = vi.fn();
    const user32 = {
      func(definition: string): (...args: unknown[]) => unknown {
        if (definition.includes('UnhookWinEvent')) {
          return () => {
            unhookCalls += 1;
            return unhookResult;
          };
        }
        if (definition.includes('SetWinEventHook')) {
          return () => 0x1234n;
        }
        return () => null;
      },
    };
    return {
      module: {
        load: vi.fn(() => user32),
        struct: vi.fn(() => ({})),
        proto: vi.fn(() => ({})),
        pointer: vi.fn(() => ({})),
        register: vi.fn(() => 0x5678n),
        unregister,
      },
      unregister,
      unhookCalls: () => unhookCalls,
    };
  }

  it('keeps the callback registered and warns when UnhookWinEvent fails', () => {
    if (process.platform !== 'win32') return;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fake = createFakeKoffi(false);
    try {
      const native = createKoffiWin32Native(fake.module);
      expect(native).not.toBeNull();
      const hook = native!.createWinEventHook(() => undefined);
      expect(hook).not.toBeNull();
      hook!.dispose();
      expect(fake.unhookCalls()).toBe(1);
      expect(fake.unregister).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('keeping WinEvent callback registered'),
      );
    } finally {
      warn.mockRestore();
    }
  });

  it('unregisters the callback only after a successful UnhookWinEvent', () => {
    if (process.platform !== 'win32') return;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const fake = createFakeKoffi(true);
    try {
      const native = createKoffiWin32Native(fake.module);
      expect(native).not.toBeNull();
      const hook = native!.createWinEventHook(() => undefined);
      expect(hook).not.toBeNull();
      hook!.dispose();
      expect(fake.unhookCalls()).toBe(1);
      expect(fake.unregister).toHaveBeenCalledWith(0x5678n);
    } finally {
      warn.mockRestore();
    }
  });

  it('logs a concise warning and returns null when the koffi module cannot initialize', () => {
    if (process.platform !== 'win32') return;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const broken = {
        load: () => {
          throw new Error('koffi native addon missing');
        },
      };
      expect(createKoffiWin32Native(broken)).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Failed to initialize koffi Win32 taskbar backend'),
        'koffi native addon missing',
      );
    } finally {
      warn.mockRestore();
    }
  });
});
