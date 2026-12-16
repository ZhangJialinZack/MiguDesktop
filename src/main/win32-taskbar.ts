export interface PhysicalRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const HWND_TOPMOST = 0xffffffffffffffffn;
export const HWND_NOTOPMOST = 0xfffffffffffffffen;
export const SWP_NOSIZE = 0x0001;
export const SWP_NOMOVE = 0x0002;
export const SWP_NOACTIVATE = 0x0010;

const GW_HWNDPREV = 3;
const EVENTS_FOREGROUND_CAPTURE_MIN = 0x0003;
const EVENTS_FOREGROUND_CAPTURE_MAX = 0x0008;
const EVENT_SYSTEM_FOREGROUND = 0x0003;
const EVENT_SYSTEM_CAPTURESTART = 0x0008;
const WINEVENT_OUTOFCONTEXT = 0x0000;
const MONITOR_DEFAULTTONEAREST = 2;
const TOPMOST_KEEPALIVE_INTERVAL_MS = 500;
const TOPMOST_BURST_DELAYS_MS = [40, 140, 320] as const;

const SHELL_NON_FULLSCREEN_CLASSES = new Set([
  'progman',
  'workerw',
  'shell_traywnd',
  'shell_secondarytraywnd',
  'windows.ui.core.corewindow',
  'applicationmanager_immersiveshellwindow',
  'multitaskingviewframe',
  'tasklistthumbnailwnd',
  'foregroundstaging',
  'shell_inputswitchtoplevelwindow',
  'nativehwndhost',
  'tooltips_class32',
  'msctfime ui',
]);

/**
 * Convert a 64-bit native window handle (Electron's getNativeWindowHandle
 * Buffer) into the BigInt representation used by Koffi 3 pointers.
 */
export function windowHandleFromBuffer(
  buffer: Buffer | null | undefined,
): bigint | null {
  if (!buffer || buffer.length < 4) return null;
  try {
    if (buffer.length >= 8) {
      const value = buffer.readBigUInt64LE(0);
      return value === 0n ? null : value;
    }
    const value = buffer.readUInt32LE(0);
    return value === 0 ? null : BigInt(value);
  } catch {
    return null;
  }
}

export interface FullscreenCandidate {
  hwnd: bigint | null;
  ownHwnd: bigint | null;
  className: string;
  visible?: boolean;
  windowRect: PhysicalRect | null;
  monitorRect: PhysicalRect | null;
}

export function isFullscreenForegroundWindow(
  candidate: FullscreenCandidate,
): boolean {
  if (!candidate.hwnd) return false;
  if (candidate.ownHwnd && candidate.hwnd === candidate.ownHwnd) return false;
  if (candidate.visible === false) return false;
  const className = candidate.className.trim().toLowerCase();
  if (!className || SHELL_NON_FULLSCREEN_CLASSES.has(className)) return false;
  if (!candidate.windowRect || !candidate.monitorRect) return false;
  const tolerance = 2;
  const w = candidate.windowRect;
  const m = candidate.monitorRect;
  return (
    w.x <= m.x + tolerance &&
    w.y <= m.y + tolerance &&
    w.width >= m.width - tolerance &&
    w.height >= m.height - tolerance
  );
}

export interface NativeWinEventHook {
  dispose(): void;
}

/** Injectable seam isolating every Koffi/Win32 call from lifecycle logic. */
export interface Win32TaskbarNative {
  findShellTrayWindow(): bigint | null;
  getWindowAbove(hwnd: bigint): bigint | null;
  getWindowRect(hwnd: bigint): PhysicalRect | null;
  isWindowVisible(hwnd: bigint): boolean;
  setWindowPos(
    hwnd: bigint,
    insertAfter: bigint | null,
    x: number,
    y: number,
    width: number,
    height: number,
    flags: number,
  ): boolean;
  createWinEventHook(
    callback: (event: number, hwnd: bigint | null) => void,
  ): NativeWinEventHook | null;
  getForegroundWindow(): bigint | null;
  getClassName(hwnd: bigint): string;
  getMonitorRect(hwnd: bigint): PhysicalRect | null;
}

interface KoffiFunction {
  (...args: unknown[]): unknown;
}

interface KoffiLibrary {
  func(definition: string): KoffiFunction;
}

interface KoffiModule {
  load(path: string): KoffiLibrary;
  struct(name: string, fields: Record<string, unknown>): unknown;
  proto(definition: string): unknown;
  pointer(type: unknown): unknown;
  register(callback: (...args: unknown[]) => void, type: unknown): bigint;
  unregister(pointerValue: bigint): void;
}

interface RawRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface RawMonitorInfo {
  cbSize: number;
  rcMonitor: RawRect;
  rcWork: RawRect;
  dwFlags: number;
}

function toBigIntPointer(value: unknown): bigint | null {
  if (typeof value === 'bigint') return value === 0n ? null : value;
  if (typeof value === 'number' && Number.isFinite(value) && value !== 0) {
    return BigInt(Math.trunc(value));
  }
  return null;
}

function toInteger(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  return 0;
}

/**
 * Koffi-backed Win32 implementation for Route A taskbar overlay keepalive.
 * Loaded lazily and wrapped so a missing/incompatible native addon never
 * crashes the app.
 */
export function createKoffiWin32Native(
  koffiOverride?: unknown,
): Win32TaskbarNative | null {
  if (process.platform !== 'win32') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const koffi = (koffiOverride ?? require('koffi')) as KoffiModule;
    const user32 = koffi.load('user32.dll');
    const RECT = koffi.struct('RECT', {
      left: 'long',
      top: 'long',
      right: 'long',
      bottom: 'long',
    });
    koffi.struct('MONITORINFO', {
      cbSize: 'uint32_t',
      rcMonitor: RECT,
      rcWork: RECT,
      dwFlags: 'uint32_t',
    });
    const WinEventProc = koffi.proto(
      'void __stdcall WinEventProc(void* hook, uint32_t event, void* hwnd, int32_t idObject, int32_t idChild, uint32_t thread, uint32_t time)',
    );

    const FindWindowW = user32.func(
      'void* __stdcall FindWindowW(str16 cls, str16 title)',
    );
    const GetWindow = user32.func(
      'void* __stdcall GetWindow(void* hwnd, uint32_t cmd)',
    );
    const GetWindowRect = user32.func(
      'bool __stdcall GetWindowRect(void* hwnd, _Out_ RECT* rect)',
    );
    const SetWindowPos = user32.func(
      'bool __stdcall SetWindowPos(void* hwnd, void* after, int x, int y, int cx, int cy, uint32_t flags)',
    );
    const IsWindowVisible = user32.func(
      'bool __stdcall IsWindowVisible(void* hwnd)',
    );
    const GetForegroundWindow = user32.func(
      'void* __stdcall GetForegroundWindow()',
    );
    const GetClassNameA = user32.func(
      'int __stdcall GetClassNameA(void* hwnd, _Out_ uint8_t* buf, int maxcount)',
    );
    const MonitorFromWindow = user32.func(
      'void* __stdcall MonitorFromWindow(void* hwnd, uint32_t flags)',
    );
    const GetMonitorInfoW = user32.func(
      'bool __stdcall GetMonitorInfoW(void* monitor, _Inout_ MONITORINFO* info)',
    );
    const SetWinEventHook = user32.func(
      'void* __stdcall SetWinEventHook(uint32_t evMin, uint32_t evMax, void* hmod, WinEventProc* cb, uint32_t pid, uint32_t tid, uint32_t flags)',
    );
    const UnhookWinEvent = user32.func(
      'bool __stdcall UnhookWinEvent(void* hook)',
    );

    const native: Win32TaskbarNative = {
      findShellTrayWindow() {
        try {
          return toBigIntPointer(FindWindowW('Shell_TrayWnd', null));
        } catch {
          return null;
        }
      },
      getWindowAbove(hwnd) {
        try {
          return toBigIntPointer(GetWindow(hwnd, GW_HWNDPREV));
        } catch {
          return null;
        }
      },
      getWindowRect(hwnd) {
        try {
          const rect: RawRect = { left: 0, top: 0, right: 0, bottom: 0 };
          if (!GetWindowRect(hwnd, rect)) return null;
          return {
            x: toInteger(rect.left),
            y: toInteger(rect.top),
            width: toInteger(rect.right) - toInteger(rect.left),
            height: toInteger(rect.bottom) - toInteger(rect.top),
          };
        } catch {
          return null;
        }
      },
      isWindowVisible(hwnd) {
        try {
          return Boolean(IsWindowVisible(hwnd));
        } catch {
          return false;
        }
      },
      setWindowPos(hwnd, insertAfter, x, y, width, height, flags) {
        try {
          return Boolean(
            SetWindowPos(
              hwnd,
              insertAfter ?? null,
              Math.round(x),
              Math.round(y),
              Math.round(width),
              Math.round(height),
              flags,
            ),
          );
        } catch {
          return false;
        }
      },
      createWinEventHook(callback) {
        try {
          const callbackPtr = koffi.register(
            (...args: unknown[]) => {
              try {
                callback(toInteger(args[1]), toBigIntPointer(args[2]));
              } catch {
                // Never allow a hook exception to escape into user32.
              }
            },
            koffi.pointer(WinEventProc),
          );
          const hook = SetWinEventHook(
            EVENTS_FOREGROUND_CAPTURE_MIN,
            EVENTS_FOREGROUND_CAPTURE_MAX,
            null,
            callbackPtr,
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
          );
          if (!hook) {
            try {
              koffi.unregister(callbackPtr);
            } catch {
              // Ignore callback cleanup failure.
            }
            return null;
          }
          return {
            dispose: () => {
              let unhooked = false;
              try {
                unhooked = Boolean(UnhookWinEvent(hook));
              } catch (error) {
                console.warn(
                  '[MiguDesktop] Failed to unhook WinEvent callback:',
                  error instanceof Error ? error.message : error,
                );
              }
              if (!unhooked) {
                console.warn(
                  '[MiguDesktop] UnhookWinEvent failed; keeping WinEvent callback registered to avoid a dangling native callback pointer.',
                );
                return;
              }
              try {
                koffi.unregister(callbackPtr);
              } catch {
                // Ignore callback unregister failure.
              }
            },
          };
        } catch {
          return null;
        }
      },
      getForegroundWindow() {
        try {
          return toBigIntPointer(GetForegroundWindow());
        } catch {
          return null;
        }
      },
      getClassName(hwnd) {
        try {
          const buffer = Buffer.alloc(256);
          const length = toInteger(GetClassNameA(hwnd, buffer, 256));
          if (length <= 0) return '';
          return buffer.subarray(0, Math.min(length, 255)).toString('ascii');
        } catch {
          return '';
        }
      },
      getMonitorRect(hwnd) {
        try {
          const monitor = toBigIntPointer(
            MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST),
          );
          if (!monitor) return null;
          const info: RawMonitorInfo = {
            cbSize: 40,
            rcMonitor: { left: 0, top: 0, right: 0, bottom: 0 },
            rcWork: { left: 0, top: 0, right: 0, bottom: 0 },
            dwFlags: 0,
          };
          if (!GetMonitorInfoW(monitor, info)) return null;
          const rect = info.rcMonitor;
          return {
            x: toInteger(rect.left),
            y: toInteger(rect.top),
            width: toInteger(rect.right) - toInteger(rect.left),
            height: toInteger(rect.bottom) - toInteger(rect.top),
          };
        } catch {
          return null;
        }
      },
    };
    return native;
  } catch (error) {
    console.warn(
      '[MiguDesktop] Failed to initialize koffi Win32 taskbar backend:',
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

export interface Win32TaskbarIntegrationOptions {
  getHwnd: () => bigint | null;
  isEnabled: () => boolean;
  isDragging?: () => boolean;
  onFullscreenChanged?: (yielded: boolean) => void;
  native?: Win32TaskbarNative | null;
  keepaliveIntervalMs?: number;
}

/**
 * Route A taskbar overlay manager:
 * - Monitors foreground/capture changes via SetWinEventHook + lightweight
 *   500ms keepalive.
 * - Checks whether Shell_TrayWnd has moved above the lyrics HWND in Z-order;
 *   when already above the taskbar, does nothing (zero flicker, zero pointer
 *   disruption).
 * - When buried behind Shell_TrayWnd (for example right after closing the
 *   Windows 11 Start Menu), performs an HWND_NOTOPMOST -> HWND_TOPMOST bounce
 *   with SWP_NOACTIVATE so the strip reliably re-surfaces and accepts clicks
 *   and horizontal dragging again.
 * - Yields (opacity/topmost off) when a real fullscreen non-shell app owns the
 *   foreground and restores afterwards.
 */
export class Win32TaskbarIntegration {
  private readonly native: Win32TaskbarNative | null;
  private readonly keepaliveIntervalMs: number;

  private active = false;
  private fullscreenYielded = false;
  private lastForegroundHwnd: bigint | null = null;
  private eventHook: NativeWinEventHook | null = null;
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;
  private burstTimers: Array<ReturnType<typeof setTimeout>> = [];

  constructor(private readonly options: Win32TaskbarIntegrationOptions) {
    this.native =
      options.native !== undefined ? options.native : createKoffiWin32Native();
    this.keepaliveIntervalMs =
      options.keepaliveIntervalMs ?? TOPMOST_KEEPALIVE_INTERVAL_MS;
  }

  hasNativeBackend(): boolean {
    return this.native !== null;
  }

  isActive(): boolean {
    return this.active;
  }

  isFullscreenYielded(): boolean {
    return this.fullscreenYielded;
  }

  /**
   * Returns whether `hwnd` currently sits above `Shell_TrayWnd` in the Z-order.
   * Returns `null` when `Shell_TrayWnd` cannot be queried (e.g. explorer
   * restart) so callers can still assert topmost directly.
   */
  isAboveShellTray(hwnd: bigint): boolean | null {
    if (!this.native) return null;
    const tray = this.native.findShellTrayWindow();
    if (!tray) return null;
    let cur = this.native.getWindowAbove(hwnd);
    let steps = 0;
    while (cur && steps < 512) {
      if (cur === tray) return false;
      cur = this.native.getWindowAbove(cur);
      steps += 1;
    }
    return true;
  }

  start(): boolean {
    if (this.active) return true;
    if (!this.native || !this.options.isEnabled() || !this.options.getHwnd()) {
      return false;
    }
    const hook = this.native.createWinEventHook((event, eventHwnd) => {
      this.handleWindowEvent(event, eventHwnd);
    });
    if (!hook) return false;
    this.eventHook = hook;
    this.active = true;
    this.keepaliveTimer = setInterval(() => {
      this.topmostTick(false);
    }, this.keepaliveIntervalMs);
    this.topmostTick(true);
    return true;
  }

  stop(): void {
    this.active = false;
    if (this.keepaliveTimer !== null) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
    for (const timer of this.burstTimers) clearTimeout(timer);
    this.burstTimers = [];
    if (this.eventHook) {
      try {
        this.eventHook.dispose();
      } catch {
        // Ignore hook cleanup failures.
      }
      this.eventHook = null;
    }
    if (this.fullscreenYielded) {
      this.fullscreenYielded = false;
      this.options.onFullscreenChanged?.(false);
    }
    this.lastForegroundHwnd = null;
  }

  private handleWindowEvent(event: number, eventHwnd: bigint | null): void {
    if (!this.active) return;
    if (
      event !== EVENT_SYSTEM_FOREGROUND &&
      event !== EVENT_SYSTEM_CAPTURESTART
    ) {
      return;
    }
    const ownHwnd = this.options.getHwnd();
    if (ownHwnd && eventHwnd === ownHwnd) return;
    if (this.options.isDragging?.()) return;
    const fg = this.native?.getForegroundWindow() ?? null;
    this.lastForegroundHwnd = fg;
    this.refreshFullscreenState();
    if (this.fullscreenYielded) return;
    this.reassertTopmostIfNeeded(true);
    this.scheduleBurst();
  }

  private scheduleBurst(): void {
    for (const timer of this.burstTimers) clearTimeout(timer);
    this.burstTimers = TOPMOST_BURST_DELAYS_MS.map((delay) =>
      setTimeout(() => {
        if (!this.active) return;
        this.refreshFullscreenState();
        if (!this.fullscreenYielded) this.reassertTopmostIfNeeded(true);
      }, delay),
    );
  }

  private topmostTick(force: boolean): void {
    if (!this.active || !this.options.isEnabled()) return;
    const fg = this.native?.getForegroundWindow() ?? null;
    const fgChanged = fg !== this.lastForegroundHwnd;
    this.lastForegroundHwnd = fg;
    this.refreshFullscreenState();
    if (!this.fullscreenYielded) {
      this.reassertTopmostIfNeeded(force || fgChanged);
    }
  }

  /**
   * Re-assert topmost Z-order above `Shell_TrayWnd`.
   * On `force: true` (foreground/capture events, burst recovery, start, or
   * fullscreen exit), always bounces `HWND_NOTOPMOST` -> `HWND_TOPMOST` with
   * `SWP_NOACTIVATE` because Windows 11 can leave `Shell_TrayWnd` intercepting
   * input even while `GetWindow(GW_HWNDPREV)` reports `aboveTray === true`.
   * On periodic keepalive (`force: false`), skips when already above
   * `Shell_TrayWnd` to avoid unnecessary Z-order churn while idle.
   */
  reassertTopmostIfNeeded(force = false): boolean {
    if (!this.native || this.fullscreenYielded) return false;
    if (!this.options.isEnabled()) return false;
    if (this.options.isDragging?.()) return false;
    const hwnd = this.options.getHwnd();
    if (!hwnd) return false;

    const aboveTray = this.isAboveShellTray(hwnd);
    if (!force && aboveTray === true) {
      return false;
    }

    const flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE;
    this.native.setWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, flags);
    return this.native.setWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, flags);
  }

  refreshFullscreenState(): boolean {
    if (!this.native) {
      this.setYielded(false);
      return false;
    }
    const ownHwnd = this.options.getHwnd();
    const foreground = this.native.getForegroundWindow();
    if (!foreground) {
      this.setYielded(false);
      return false;
    }
    const yielded = isFullscreenForegroundWindow({
      hwnd: foreground,
      ownHwnd,
      className: this.native.getClassName(foreground),
      visible: this.native.isWindowVisible(foreground),
      windowRect: this.native.getWindowRect(foreground),
      monitorRect: this.native.getMonitorRect(foreground),
    });
    this.setYielded(yielded);
    return yielded;
  }

  private setYielded(value: boolean): void {
    if (this.fullscreenYielded === value) return;
    this.fullscreenYielded = value;
    try {
      this.options.onFullscreenChanged?.(value);
    } catch {
      // Yield callback must never destabilize the event hook.
    }
    if (!value && this.active) this.reassertTopmostIfNeeded(true);
  }

  dispose(): void {
    this.stop();
  }
}
