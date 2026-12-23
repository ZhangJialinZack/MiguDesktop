import type {
  AppInfo,
  AudioQuality,
  ApplyWindowSizeResult,
  ClearWebDataResult,
  CloseAction,
  LyricsCommand,
  LyricsSettings,
  LyricsSnapshot,
  LyricsState,
  NavigationState,
  PlaybackState,
  PlayerCommand,
  Settings,
  ShortcutAction,
  ShortcutStatusMap,
  ShortcutUpdateResult,
  StartupResult,
  TaskbarTheme,
  UpdateState,
} from './types';

/**
 * Every IPC channel used by MiguDesktop is declared here so main, preload and
 * renderer code share a single strongly-typed contract.
 */
export const IPC = {
  // App / shell
  AppGetInfo: 'app:get-info',
  AppOpenRepository: 'app:open-repository',

  // Settings window -> main
  SettingsGet: 'settings:get',
  SettingsSetTheme: 'settings:set-theme',
  SettingsSetCloseAction: 'settings:set-close-action',
  SettingsSetAutoCheckUpdates: 'settings:set-auto-check-updates',
  SettingsSetLaunchAtStartup: 'settings:set-launch-at-startup',
  SettingsApplyWindowSize: 'settings:apply-window-size',
  SettingsResetWindowBounds: 'settings:reset-window-bounds',
  SettingsClearWebData: 'settings:clear-web-data',
  SettingsCloseWindow: 'settings:close-window',
  SettingsSetLyrics: 'settings:set-lyrics',
  SettingsSetAudioQuality: 'settings:set-audio-quality',

  // Global shortcuts
  ShortcutsGetStatuses: 'shortcuts:get-statuses',
  ShortcutsSetEnabled: 'shortcuts:set-enabled',
  ShortcutsSetShortcut: 'shortcuts:set-shortcut',
  ShortcutsReset: 'shortcuts:reset',
  ShortcutsSetRecording: 'shortcuts:set-recording',

  // Updater
  UpdaterGetState: 'updater:get-state',
  UpdaterCheck: 'updater:check',
  UpdaterDownload: 'updater:download',
  UpdaterInstall: 'updater:install',
  UpdaterOpenRelease: 'updater:open-release',

  // Mini Player -> main
  MiniGetPlayback: 'mini:get-playback',
  MiniPlayPause: 'mini:play-pause',
  MiniPrevious: 'mini:previous',
  MiniNext: 'mini:next',
  MiniSeek: 'mini:seek',
  MiniRestoreMain: 'mini:restore-main',
  MiniHideToTray: 'mini:hide-to-tray',

  // Player Bridge (preload <-> main)
  BridgeDiagnostic: 'bridge:playback-diagnostic',
  BridgeState: 'bridge:playback-state',
  BridgeCommand: 'bridge:player-command',
  BridgeOpenSettings: 'bridge:open-settings',
  BridgeNavigateBack: 'bridge:navigate-back',
  BridgeNavigateForward: 'bridge:navigate-forward',
  BridgeReload: 'bridge:reload',
  BridgeGetNavState: 'bridge:get-nav-state',
  BridgeLyrics: 'bridge:lyrics',
  BridgeToggleLyrics: 'bridge:toggle-lyrics',
  BridgeGetLyricsVisible: 'bridge:get-lyrics-visible',
  BridgeGetAudioQuality: 'bridge:get-audio-quality',
  BridgeSetAudioQuality: 'bridge:set-audio-quality',

  // Desktop lyrics window
  LyricsGetSnapshot: 'lyrics:get-snapshot',
  LyricsCommand: 'lyrics:command',
  LyricsDragStart: 'lyrics:drag-start',
  LyricsDragMove: 'lyrics:drag-move',
  LyricsDragEnd: 'lyrics:drag-end',
  LyricsSetMouseThrough: 'lyrics:set-mouse-through',

  // Main -> local renderer events
  EventSettingsChanged: 'event:settings-changed',
  EventShortcutStatuses: 'event:shortcut-statuses',
  EventUpdaterState: 'event:updater-state',
  EventPlaybackChanged: 'event:playback-changed',
  EventNavStateChanged: 'event:nav-state-changed',
  EventLyricsVisibilityChanged: 'event:lyrics-visibility-changed',
  EventLyricsStateChanged: 'event:lyrics-state-changed',
  EventLyricsSettingsChanged: 'event:lyrics-settings-changed',
  EventTaskbarThemeChanged: 'event:taskbar-theme-changed',
  EventAudioQualityChanged: 'event:audio-quality-changed',
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];

export interface IpcInvokeMap {
  [IPC.AppGetInfo]: { args: []; result: AppInfo };
  [IPC.AppOpenRepository]: { args: []; result: void };

  [IPC.SettingsGet]: { args: []; result: Settings };
  [IPC.SettingsSetTheme]: { args: [theme: Settings['theme']]; result: Settings };
  [IPC.SettingsSetCloseAction]: { args: [action: CloseAction]; result: Settings };
  [IPC.SettingsSetAutoCheckUpdates]: { args: [enabled: boolean]; result: Settings };
  [IPC.SettingsSetLaunchAtStartup]: {
    args: [enabled: boolean];
    result: StartupResult;
  };
  [IPC.SettingsApplyWindowSize]: {
    args: [size: { width: number; height: number }];
    result: ApplyWindowSizeResult;
  };
  [IPC.SettingsResetWindowBounds]: { args: []; result: ApplyWindowSizeResult };
  [IPC.SettingsClearWebData]: { args: []; result: ClearWebDataResult };
  [IPC.SettingsCloseWindow]: { args: []; result: void };
  [IPC.SettingsSetLyrics]: {
    args: [patch: Partial<LyricsSettings>];
    result: Settings;
  };
  [IPC.SettingsSetAudioQuality]: {
    args: [quality: AudioQuality];
    result: Settings;
  };

  [IPC.ShortcutsGetStatuses]: { args: []; result: ShortcutStatusMap };
  [IPC.ShortcutsSetEnabled]: {
    args: [enabled: boolean];
    result: ShortcutUpdateResult;
  };
  [IPC.ShortcutsSetShortcut]: {
    args: [action: ShortcutAction, accelerator: string];
    result: ShortcutUpdateResult;
  };
  [IPC.ShortcutsReset]: { args: []; result: ShortcutUpdateResult };
  [IPC.ShortcutsSetRecording]: { args: [recording: boolean]; result: void };

  [IPC.UpdaterGetState]: { args: []; result: UpdateState };
  [IPC.UpdaterCheck]: { args: []; result: UpdateState };
  [IPC.UpdaterDownload]: { args: []; result: UpdateState };
  [IPC.UpdaterInstall]: { args: []; result: boolean };
  [IPC.UpdaterOpenRelease]: { args: []; result: void };

  [IPC.MiniGetPlayback]: { args: []; result: PlaybackState };
  [IPC.MiniPlayPause]: { args: []; result: void };
  [IPC.MiniPrevious]: { args: []; result: void };
  [IPC.MiniNext]: { args: []; result: void };
  [IPC.MiniSeek]: { args: [time: number]; result: void };
  [IPC.MiniRestoreMain]: { args: []; result: void };
  [IPC.MiniHideToTray]: { args: []; result: void };

  [IPC.BridgeGetNavState]: { args: []; result: NavigationState };
  [IPC.BridgeGetLyricsVisible]: { args: []; result: boolean };
  [IPC.BridgeGetAudioQuality]: { args: []; result: AudioQuality };
  [IPC.BridgeSetAudioQuality]: {
    args: [quality: AudioQuality];
    result: Settings;
  };

  [IPC.LyricsGetSnapshot]: { args: []; result: LyricsSnapshot };
  [IPC.LyricsCommand]: { args: [command: LyricsCommand]; result: void };
}

export interface IpcEventMap {
  [IPC.EventSettingsChanged]: Settings;
  [IPC.EventShortcutStatuses]: ShortcutStatusMap;
  [IPC.EventUpdaterState]: UpdateState;
  [IPC.EventPlaybackChanged]: PlaybackState;
  [IPC.BridgeCommand]: PlayerCommand;
  [IPC.EventNavStateChanged]: NavigationState;
  [IPC.EventLyricsVisibilityChanged]: boolean;
  [IPC.EventLyricsStateChanged]: LyricsState;
  [IPC.EventLyricsSettingsChanged]: LyricsSettings;
  [IPC.EventTaskbarThemeChanged]: TaskbarTheme | null;
  [IPC.EventAudioQualityChanged]: AudioQuality;
}

export type InvokeChannel = keyof IpcInvokeMap;
export type InvokeArgs<K extends InvokeChannel> = IpcInvokeMap[K]['args'];
export type InvokeResult<K extends InvokeChannel> = IpcInvokeMap[K]['result'];
export type EventChannel = keyof IpcEventMap;
export type EventPayload<K extends EventChannel> = IpcEventMap[K];

export type Unsubscribe = () => void;

export interface MiniPlayerApi {
  getPlayback(): Promise<PlaybackState>;
  onPlaybackChanged(listener: (state: PlaybackState) => void): Unsubscribe;
  playPause(): Promise<void>;
  previous(): Promise<void>;
  next(): Promise<void>;
  seek(time: number): Promise<void>;
  restoreMain(): Promise<void>;
  hideToTray(): Promise<void>;
}

export interface SettingsApi {
  getAppInfo(): Promise<AppInfo>;
  getSettings(): Promise<Settings>;
  getShortcutStatuses(): Promise<ShortcutStatusMap>;
  getUpdaterState(): Promise<UpdateState>;

  onSettingsChanged(listener: (settings: Settings) => void): Unsubscribe;
  onShortcutStatuses(listener: (statuses: ShortcutStatusMap) => void): Unsubscribe;
  onUpdaterState(listener: (state: UpdateState) => void): Unsubscribe;

  setTheme(theme: Settings['theme']): Promise<Settings>;
  setCloseAction(action: CloseAction): Promise<Settings>;
  setAutoCheckUpdates(enabled: boolean): Promise<Settings>;
  setLaunchAtStartup(enabled: boolean): Promise<StartupResult>;
  applyWindowSize(size: { width: number; height: number }): Promise<ApplyWindowSizeResult>;
  resetWindowBounds(): Promise<ApplyWindowSizeResult>;
  clearWebData(): Promise<ClearWebDataResult>;
  closeWindow(): Promise<void>;
  setLyrics(patch: Partial<LyricsSettings>): Promise<Settings>;
  setAudioQuality(quality: AudioQuality): Promise<Settings>;

  setShortcutsEnabled(enabled: boolean): Promise<ShortcutUpdateResult>;
  setShortcut(action: ShortcutAction, accelerator: string): Promise<ShortcutUpdateResult>;
  resetShortcuts(): Promise<ShortcutUpdateResult>;
  setShortcutRecording(recording: boolean): Promise<void>;

  checkForUpdates(): Promise<UpdateState>;
  downloadUpdate(): Promise<UpdateState>;
  installUpdate(): Promise<boolean>;
  openReleasePage(): Promise<void>;
  openRepository(): Promise<void>;
}

export interface LyricsApi {
  supportsTaskbar: boolean;
  getSnapshot(): Promise<LyricsSnapshot>;
  onLyricsState(listener: (state: LyricsState) => void): Unsubscribe;
  onPlaybackChanged(listener: (state: PlaybackState) => void): Unsubscribe;
  onSettingsChanged(listener: (settings: LyricsSettings) => void): Unsubscribe;
  onTaskbarThemeChanged(
    listener: (theme: TaskbarTheme | null) => void,
  ): Unsubscribe;
  command(command: LyricsCommand): Promise<void>;
  startDrag(): void;
  dragMove(): void;
  endDrag(): void;
  setMouseThrough(ignore: boolean): void;
}

export const MINI_PLAYER_WINDOW_GLOBAL = 'miguMiniPlayer';
export const SETTINGS_WINDOW_GLOBAL = 'miguSettings';
export const LYRICS_WINDOW_GLOBAL = 'miguLyrics';
