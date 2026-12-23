import path from 'node:path';
import { createPlaybackLog } from './playback-log';
import { app, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import {
  IPC,
  type InvokeArgs,
  type InvokeChannel,
  type InvokeResult,
} from '../shared/ipc';
import type {
  AppInfo,
  ApplyWindowSizeResult,
  AudioQuality,
  ClearWebDataResult,
  CloseAction,
  LyricsCommand,
  LyricsSettings,
  LyricsSnapshot,
  NavigationState,
  PlaybackState,
  Settings,
  ShortcutAction,
  ShortcutStatusMap,
  ShortcutUpdateResult,
  StartupResult,
} from '../shared/types';
import type { UpdaterManager } from './updater-manager';

/**
 * The runtime facade implemented by the main entry point. IPC handlers contain
 * only validation/sender checks and delegate all state changes to the runtime.
 */
export interface IpcRuntime {
  getSettings(): Settings;
  getAppInfo(): AppInfo;
  getShortcutStatuses(): ShortcutStatusMap;
  openRepository(): Promise<void>;

  setTheme(theme: Settings['theme']): Settings;
  setCloseAction(action: CloseAction): Settings;
  setAutoCheckUpdates(enabled: boolean): Settings;
  setLaunchAtStartup(enabled: boolean): Promise<StartupResult>;
  applyBoundsSize(width: number, height: number): Promise<ApplyWindowSizeResult>;
  resetBounds(): ApplyWindowSizeResult;
  clearWebData(): Promise<ClearWebDataResult>;
  closeSettingsWindow(): void;
  setLyrics(patch: Partial<LyricsSettings>): Settings;
  getAudioQuality(): AudioQuality;
  setAudioQuality(quality: AudioQuality): Settings;

  setShortcutsEnabled(enabled: boolean): ShortcutUpdateResult;
  setShortcut(action: ShortcutAction, accelerator: string): ShortcutUpdateResult;
  resetShortcuts(): ShortcutUpdateResult;
  setShortcutRecording(recording: boolean): void;

  getNavigationState(): NavigationState;
  navigateBack(): void;
  navigateForward(): void;
  reloadMain(): void;

  getPlayback(): PlaybackState;
  miniPlayPause(): void;
  miniPrevious(): void;
  miniNext(): void;
  miniSeek(time: number): void;
  miniRestoreMain(): void;
  miniHideToTray(): void;

  isSettingsSender(webContents: WebContents): boolean;
  isMiniSender(webContents: WebContents): boolean;
  isMainSender(webContents: WebContents): boolean;
  isLyricsSender(webContents: WebContents): boolean;
  ingestBridgeState(raw: unknown): void;
  ingestBridgeLyrics(raw: unknown): void;
  openSettingsFromBridge(): void;
  toggleDesktopLyrics(): void;
  getDesktopLyricsVisible(): boolean;
  getLyricsSnapshot(): LyricsSnapshot;
  handleLyricsCommand(command: unknown): void;
  startLyricsDrag(): void;
  moveLyricsDrag(): void;
  endLyricsDrag(): void;
  setLyricsMouseThrough(ignore: boolean): void;
}

function registerSettingsInvoke<K extends InvokeChannel>(
  channel: K,
  runtime: IpcRuntime,
  handler: (
    ...args: InvokeArgs<K>
  ) => InvokeResult<K> | Promise<InvokeResult<K>>,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    if (!runtime.isSettingsSender(event.sender)) {
      throw new Error('Unauthorized IPC sender');
    }
    return handler(...(args as unknown as InvokeArgs<K>));
  });
}

function registerMiniInvoke<K extends InvokeChannel>(
  channel: K,
  runtime: IpcRuntime,
  handler: (
    ...args: InvokeArgs<K>
  ) => InvokeResult<K> | Promise<InvokeResult<K>>,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    if (!runtime.isMiniSender(event.sender)) {
      throw new Error('Unauthorized IPC sender');
    }
    return handler(...(args as unknown as InvokeArgs<K>));
  });
}

function registerMainInvoke<K extends InvokeChannel>(
  channel: K,
  runtime: IpcRuntime,
  handler: (
    ...args: InvokeArgs<K>
  ) => InvokeResult<K> | Promise<InvokeResult<K>>,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    if (!runtime.isMainSender(event.sender)) {
      throw new Error('Unauthorized IPC sender');
    }
    return handler(...(args as unknown as InvokeArgs<K>));
  });
}

function registerLyricsInvoke<K extends InvokeChannel>(
  channel: K,
  runtime: IpcRuntime,
  handler: (
    ...args: InvokeArgs<K>
  ) => InvokeResult<K> | Promise<InvokeResult<K>>,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
    if (!runtime.isLyricsSender(event.sender)) {
      throw new Error('Unauthorized IPC sender');
    }
    return handler(...(args as unknown as InvokeArgs<K>));
  });
}

export function registerIpcHandlers(
  runtime: IpcRuntime,
  updater: UpdaterManager,
): void {
  registerSettingsInvoke(IPC.AppGetInfo, runtime, () => runtime.getAppInfo());
  registerSettingsInvoke(IPC.AppOpenRepository, runtime, () =>
    runtime.openRepository(),
  );

  registerSettingsInvoke(IPC.SettingsGet, runtime, () => runtime.getSettings());
  registerSettingsInvoke(IPC.SettingsSetTheme, runtime, (theme) => runtime.setTheme(theme));
  registerSettingsInvoke(
    IPC.SettingsSetCloseAction,
    runtime,
    (action: CloseAction) => runtime.setCloseAction(action),
  );
  registerSettingsInvoke(
    IPC.SettingsSetAutoCheckUpdates,
    runtime,
    (enabled: boolean) => runtime.setAutoCheckUpdates(enabled),
  );
  registerSettingsInvoke(
    IPC.SettingsSetLaunchAtStartup,
    runtime,
    (enabled: boolean) => runtime.setLaunchAtStartup(enabled),
  );
  registerSettingsInvoke(
    IPC.SettingsApplyWindowSize,
    runtime,
    (size: { width: number; height: number }) => {
      const width = Number(size?.width);
      const height = Number(size?.height);
      return runtime.applyBoundsSize(width, height);
    },
  );
  registerSettingsInvoke(IPC.SettingsResetWindowBounds, runtime, () =>
    runtime.resetBounds(),
  );
  registerSettingsInvoke(IPC.SettingsClearWebData, runtime, () =>
    runtime.clearWebData(),
  );
  registerSettingsInvoke(IPC.SettingsCloseWindow, runtime, () => {
    runtime.closeSettingsWindow();
  });
  registerSettingsInvoke(IPC.SettingsSetLyrics, runtime, (patch) =>
    runtime.setLyrics(patch),
  );
  registerSettingsInvoke(
    IPC.SettingsSetAudioQuality,
    runtime,
    (quality: AudioQuality) => runtime.setAudioQuality(quality),
  );

  registerSettingsInvoke(IPC.ShortcutsGetStatuses, runtime, () =>
    runtime.getShortcutStatuses(),
  );
  registerSettingsInvoke(
    IPC.ShortcutsSetEnabled,
    runtime,
    (enabled: boolean) => runtime.setShortcutsEnabled(enabled === true),
  );
  registerSettingsInvoke(
    IPC.ShortcutsSetShortcut,
    runtime,
    (action: ShortcutAction, accelerator: string) => {
      if (
        action !== 'playPause' &&
        action !== 'previousTrack' &&
        action !== 'nextTrack' &&
        action !== 'toggleMiniPlayer' &&
        action !== 'toggleMainWindow' &&
        action !== 'toggleDesktopLyrics'
      ) {
        throw new Error('Unknown shortcut action');
      }
      if (typeof accelerator !== 'string') {
        throw new Error('Invalid accelerator');
      }
      return runtime.setShortcut(action, accelerator);
    },
  );
  registerSettingsInvoke(IPC.ShortcutsReset, runtime, () =>
    runtime.resetShortcuts(),
  );
  registerSettingsInvoke(
    IPC.ShortcutsSetRecording,
    runtime,
    (recording: boolean) => {
      runtime.setShortcutRecording(recording === true);
    },
  );

  registerSettingsInvoke(IPC.UpdaterGetState, runtime, () => updater.getState());
  registerSettingsInvoke(IPC.UpdaterCheck, runtime, () => updater.check());
  registerSettingsInvoke(IPC.UpdaterDownload, runtime, () => updater.download());
  registerSettingsInvoke(IPC.UpdaterInstall, runtime, () => updater.install());
  registerSettingsInvoke(IPC.UpdaterOpenRelease, runtime, async () => {
    await updater.openRelease();
  });

  registerMiniInvoke(IPC.MiniGetPlayback, runtime, () => runtime.getPlayback());
  registerMiniInvoke(IPC.MiniPlayPause, runtime, () => {
    runtime.miniPlayPause();
  });
  registerMiniInvoke(IPC.MiniPrevious, runtime, () => {
    runtime.miniPrevious();
  });
  registerMiniInvoke(IPC.MiniNext, runtime, () => {
    runtime.miniNext();
  });
  registerMiniInvoke(IPC.MiniSeek, runtime, (time: number) => {
    const numeric = Number(time);
    if (Number.isFinite(numeric)) runtime.miniSeek(numeric);
  });
  registerMiniInvoke(IPC.MiniRestoreMain, runtime, () => {
    runtime.miniRestoreMain();
  });
  registerMiniInvoke(IPC.MiniHideToTray, runtime, () => {
    runtime.miniHideToTray();
  });

  registerMainInvoke(IPC.BridgeGetNavState, runtime, () =>
    runtime.getNavigationState(),
  );
  registerMainInvoke(IPC.BridgeGetLyricsVisible, runtime, () =>
    runtime.getDesktopLyricsVisible(),
  );
  registerMainInvoke(IPC.BridgeGetAudioQuality, runtime, () =>
    runtime.getAudioQuality(),
  );
  registerMainInvoke(
    IPC.BridgeSetAudioQuality,
    runtime,
    (quality: AudioQuality) => runtime.setAudioQuality(quality),
  );
  registerLyricsInvoke(IPC.LyricsGetSnapshot, runtime, () =>
    runtime.getLyricsSnapshot(),
  );
  registerLyricsInvoke(
    IPC.LyricsCommand,
    runtime,
    (command: LyricsCommand) => runtime.handleLyricsCommand(command),
  );

  // Player Bridge state arrives only from the Main Window's preload. The remote
  // Migu page cannot send IPC directly (contextIsolation + no nodeIntegration).
  const logPlayback = createPlaybackLog(path.join(app.getPath('userData'), 'playback.jsonl'));
  ipcMain.on(IPC.BridgeDiagnostic, (event, raw: unknown) => {
    if (!runtime.isMainSender(event.sender)) return;
    logPlayback(raw, runtime.getSettings().audioQuality);
  });
  ipcMain.on(IPC.BridgeState, (event, raw: unknown) => {
    if (!runtime.isMainSender(event.sender)) return;
    runtime.ingestBridgeState(raw);
  });

  ipcMain.on(IPC.BridgeOpenSettings, (event) => {
    if (!runtime.isMainSender(event.sender)) return;
    runtime.openSettingsFromBridge();
  });

  ipcMain.on(IPC.BridgeNavigateBack, (event) => {
    if (!runtime.isMainSender(event.sender)) return;
    runtime.navigateBack();
  });

  ipcMain.on(IPC.BridgeNavigateForward, (event) => {
    if (!runtime.isMainSender(event.sender)) return;
    runtime.navigateForward();
  });

  ipcMain.on(IPC.BridgeReload, (event) => {
    if (!runtime.isMainSender(event.sender)) return;
    runtime.reloadMain();
  });

  ipcMain.on(IPC.BridgeLyrics, (event, raw: unknown) => {
    if (!runtime.isMainSender(event.sender)) return;
    runtime.ingestBridgeLyrics(raw);
  });

  ipcMain.on(IPC.BridgeToggleLyrics, (event) => {
    if (!runtime.isMainSender(event.sender)) return;
    runtime.toggleDesktopLyrics();
  });

  ipcMain.on(IPC.LyricsDragStart, (event) => {
    if (!runtime.isLyricsSender(event.sender)) return;
    runtime.startLyricsDrag();
  });

  ipcMain.on(IPC.LyricsDragMove, (event) => {
    if (!runtime.isLyricsSender(event.sender)) return;
    runtime.moveLyricsDrag();
  });

  ipcMain.on(IPC.LyricsDragEnd, (event) => {
    if (!runtime.isLyricsSender(event.sender)) return;
    runtime.endLyricsDrag();
  });

  ipcMain.on(IPC.LyricsSetMouseThrough, (event, ignore: unknown) => {
    if (!runtime.isLyricsSender(event.sender)) return;
    runtime.setLyricsMouseThrough(ignore === true);
  });
}
