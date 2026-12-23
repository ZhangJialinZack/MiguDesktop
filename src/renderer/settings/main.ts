import {
  SHORTCUT_ACTIONS,
  SHORTCUT_LABELS,
} from '../../shared/defaults';
import {
  getAudioQualityMeta,
  sanitizeAudioQuality,
} from '../../shared/audio-quality';
import type { SettingsApi } from '../../shared/ipc';
import type {
  AppInfo,
  AudioQuality,
  CloseAction,
  LyricsSettings,
  Settings,
  ShortcutAction,
  ShortcutStatus,
  ShortcutStatusMap,
  UpdateState,
} from '../../shared/types';
import {
  formatAcceleratorForDisplay,
  keyboardEventToAccelerator,
} from '../../main/shortcut-manager';
import { renderUpdateNotesInto } from './update-notes';

declare global {
  interface Window {
    miguSettings: SettingsApi;
  }
}

const api = window.miguSettings;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing Settings element: #${id}`);
  return element as T;
}

function requireElement<T extends HTMLElement>(selector: string): T {
  const element = document.querySelector(selector);
  if (!element) throw new Error(`Missing Settings element: ${selector}`);
  return element as T;
}

const headerVersion = byId<HTMLSpanElement>('header-version');
const currentVersion = byId<HTMLSpanElement>('current-version');
const aboutVersion = byId<HTMLSpanElement>('about-version');

const themeRadios = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="theme"]'));
const closeRadios = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="close-action"]'),
);
const startupSwitch = byId<HTMLInputElement>('startup-switch');
const boundsWidth = byId<HTMLInputElement>('bounds-width');
const boundsHeight = byId<HTMLInputElement>('bounds-height');
const applySizeBtn = byId<HTMLButtonElement>('apply-size-btn');
const resetSizeBtn = byId<HTMLButtonElement>('reset-size-btn');
const sizeMessage = byId<HTMLDivElement>('size-message');
const audioQualityRadios = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="audio-quality"]'),
);

const shortcutsSwitch = byId<HTMLInputElement>('shortcuts-switch');
const shortcutList = byId<HTMLDivElement>('shortcut-list');
const shortcutError = byId<HTMLDivElement>('shortcut-error');
const resetShortcutsBtn = byId<HTMLButtonElement>('reset-shortcuts-btn');

const lyricsVisibleSwitch = byId<HTMLInputElement>('lyrics-visible-switch');
const lyricsLockedSwitch = byId<HTMLInputElement>('lyrics-locked-switch');
const lyricsSurfaceRadios = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="lyrics-surface"]'),
);
const taskbarAlignRadios = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="taskbar-align"]'),
);
const resetTaskbarPosBtn = byId<HTMLButtonElement>('reset-taskbar-pos-btn');
const lyricsModeRadios = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="lyrics-mode"]'),
);
const lyricsFontSize = byId<HTMLInputElement>('lyrics-font-size');
const lyricsFontSizeValue = byId<HTMLSpanElement>('lyrics-font-size-value');
const lyricsColorSwatches = Array.from(
  document.querySelectorAll<HTMLButtonElement>(
    '#lyrics-color-swatches .color-swatch',
  ),
);

const autoUpdateSwitch = byId<HTMLInputElement>('auto-update-switch');
const checkUpdateBtn = byId<HTMLButtonElement>('check-update-btn');
const updatePanel = byId<HTMLDivElement>('update-panel');
const updateText = byId<HTMLSpanElement>('update-text');
const showUpdateBtn = byId<HTMLButtonElement>('show-update-btn');
const updateDetails = byId<HTMLDivElement>('update-details');
const updateVersionLine = byId<HTMLDivElement>('update-version-line');
const updateNotes = byId<HTMLDivElement>('update-notes');
const downloadProgress = byId<HTMLDivElement>('download-progress');
const downloadProgressFill = byId<HTMLDivElement>('download-progress-fill');
const downloadProgressLabel = byId<HTMLSpanElement>('download-progress-label');
const updatePrimaryBtn = byId<HTMLButtonElement>('update-primary-btn');
const openReleaseBtn = byId<HTMLButtonElement>('open-release-btn');
const dismissUpdateBtn = byId<HTMLButtonElement>('dismiss-update-btn');

const clearCacheBtn = byId<HTMLButtonElement>('clear-cache-btn');
const clearModal = byId<HTMLDivElement>('clear-modal');
const clearModalDialog = requireElement<HTMLDivElement>('#clear-modal .modal');
const clearCancelBtn = byId<HTMLButtonElement>('clear-cancel-btn');
const clearConfirmBtn = byId<HTMLButtonElement>('clear-confirm-btn');
const toast = byId<HTMLDivElement>('toast');
const openRepoBtn = byId<HTMLButtonElement>('open-repo-btn');

const MODIFIER_KEY_NAMES = new Set([
  'Control',
  'Shift',
  'Alt',
  'Meta',
  'AltGraph',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'OS',
  'Super',
  'Hyper',
  'Fn',
  'FnLock',
  'Symbol',
  'SymbolLock',
  'Dead',
  'Process',
]);

let appInfo: AppInfo | null = null;
let settings: Settings | null = null;
let shortcutStatuses: ShortcutStatusMap | null = null;
let updaterState: UpdateState | null = null;
let recordingAction: ShortcutAction | null = null;
let dismissedVersion: string | null = null;
let modalOpen = false;
let initialized = false;
let toastTimer: number | null = null;

let pendingSettings: Settings | null = null;
let pendingShortcutStatuses: ShortcutStatusMap | null = null;
let pendingUpdaterState: UpdateState | null = null;

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return '未知错误';
}

function showToast(message: string, duration = 3600): void {
  if (!message) return;
  toast.textContent = message;
  toast.hidden = false;
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
    toastTimer = null;
  }, duration);
}

function showSizeMessage(text: string, kind: 'error' | 'success' | null): void {
  if (!text) {
    sizeMessage.hidden = true;
    sizeMessage.textContent = '';
    return;
  }
  sizeMessage.hidden = false;
  sizeMessage.className = `inline-message${kind === 'success' ? ' success' : ''}`;
  sizeMessage.textContent = text;
}

function renderAppInfo(): void {
  if (!appInfo) return;
  const version = `v${appInfo.version}`;
  headerVersion.textContent = version;
  currentVersion.textContent = version;
  aboutVersion.textContent = version;
}

function renderSizeInputs(force: boolean): void {
  if (!settings) return;
  if (
    !force &&
    (document.activeElement === boundsWidth ||
      document.activeElement === boundsHeight)
  ) {
    return;
  }
  boundsWidth.value = String(settings.bounds.width);
  boundsHeight.value = String(settings.bounds.height);
  boundsWidth.max = String(Math.max(900, 3840));
  boundsHeight.max = String(Math.max(600, 2160));
}

function renderGeneral(forceSizeInputs = false): void {
  if (!settings) return;
  for (const radio of themeRadios) radio.checked = radio.value === settings.theme;
  for (const radio of closeRadios) {
    radio.checked = radio.value === settings.closeAction;
  }
  startupSwitch.checked = settings.launchAtStartup;
  autoUpdateSwitch.checked = settings.autoCheckUpdates;
  shortcutsSwitch.checked = settings.shortcuts.enabled;
  for (const radio of audioQualityRadios) {
    radio.checked = radio.value === settings.audioQuality;
  }
  renderSizeInputs(forceSizeInputs);
  renderLyrics();
}

function renderLyrics(): void {
  if (!settings) return;
  const lyrics = settings.lyrics;
  lyricsVisibleSwitch.checked = lyrics.visible;
  lyricsLockedSwitch.checked = lyrics.locked;
  for (const radio of lyricsSurfaceRadios) {
    radio.checked = radio.value === lyrics.surface;
  }
  for (const radio of taskbarAlignRadios) {
    radio.checked = radio.value === lyrics.taskbarAlign;
  }
  for (const radio of lyricsModeRadios) {
    radio.checked = radio.value === lyrics.mode;
  }
  lyricsFontSize.value = String(lyrics.fontSize);
  lyricsFontSizeValue.textContent = `${lyrics.fontSize}px`;
  for (const swatch of lyricsColorSwatches) {
    const selected =
      (swatch.dataset.color ?? '').toUpperCase() ===
      lyrics.accentColor.toUpperCase();
    swatch.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }
}

async function updateLyrics(
  patch: Partial<LyricsSettings>,
  successMessage?: string,
): Promise<void> {
  try {
    const next = await api.setLyrics(patch);
    setSettings(next);
    if (successMessage) showToast(successMessage);
  } catch (error) {
    showToast(`更新桌面歌词设置失败：${errorText(error)}`);
    renderLyrics();
  }
}

interface BadgeInfo {
  text: string;
  cls: 'ok' | 'error' | 'idle' | 'recording';
  title?: string;
}

function shortcutBadge(
  action: ShortcutAction,
  accelerator: string,
  status: ShortcutStatus | undefined,
  currentSettings: Settings,
): BadgeInfo {
  if (recordingAction === action) {
    return {
      text: '录制中',
      cls: 'recording',
      title: '请按下组合键；Esc 取消，Backspace 清空',
    };
  }
  if (!currentSettings.shortcuts.enabled) {
    return { text: '已停用', cls: 'idle', title: '全局快捷键总开关已关闭' };
  }
  if (status?.registered) {
    return { text: '已生效', cls: 'ok', title: '已成功注册到系统' };
  }
  if (status?.error) {
    const error = status.error;
    let text = '未生效';
    if (error.includes('重复')) text = '冲突';
    else if (error.includes('占用')) text = '被占用';
    else if (error.includes('媒体')) text = '系统接管';
    else if (
      error.includes('格式') ||
      error.includes('不支持') ||
      error.includes('修饰键') ||
      error.includes('缺少')
    ) {
      text = '无效';
    }
    return { text, cls: 'error', title: error };
  }
  if (!accelerator.trim()) {
    return { text: '未设置', cls: 'idle', title: '点击输入框录制快捷键' };
  }
  return { text: '未生效', cls: 'error', title: '快捷键尚未注册' };
}

function renderShortcuts(): void {
  if (!settings) return;
  const currentSettings = settings;
  const fragment = document.createDocumentFragment();

  for (const action of SHORTCUT_ACTIONS) {
    const accelerator = currentSettings.shortcuts.bindings[action] ?? '';
    const status = shortcutStatuses?.[action];
    const row = document.createElement('div');
    row.className = 'shortcut-row';

    const label = document.createElement('div');
    label.className = 'shortcut-label';
    label.textContent = SHORTCUT_LABELS[action];
    label.title = SHORTCUT_LABELS[action];

    const input = document.createElement('button');
    input.type = 'button';
    input.className = 'accelerator-input';
    input.dataset.action = action;
    input.title = `点击录制「${SHORTCUT_LABELS[action]}」全局快捷键`;
    input.setAttribute('aria-label', `${SHORTCUT_LABELS[action]} 快捷键`);

    const inputText = document.createElement('span');
    inputText.className = 'accel-text';
    if (recordingAction === action) {
      input.classList.add('recording');
      inputText.textContent = '请按下组合键…';
    } else if (!accelerator.trim()) {
      input.classList.add('placeholder');
      inputText.textContent = '未设置（点击录制）';
    } else {
      inputText.textContent = formatAcceleratorForDisplay(accelerator, appInfo?.platform);
    }
    input.append(inputText);
    input.addEventListener('click', () => startRecording(action));

    const badgeInfo = shortcutBadge(action, accelerator, status, currentSettings);
    const badge = document.createElement('span');
    badge.className = `status-badge ${badgeInfo.cls}`;
    badge.textContent = badgeInfo.text;
    if (badgeInfo.title) {
      badge.title = badgeInfo.title;
      badge.setAttribute('aria-label', badgeInfo.title);
    }

    row.append(label, input, badge);
    fragment.append(row);
  }

  shortcutList.replaceChildren(fragment);

  const errors: string[] = [];
  if (currentSettings.shortcuts.enabled && shortcutStatuses) {
    for (const action of SHORTCUT_ACTIONS) {
      const accelerator = currentSettings.shortcuts.bindings[action] ?? '';
      const error = shortcutStatuses[action]?.error;
      if (error && accelerator.trim()) {
        errors.push(`${SHORTCUT_LABELS[action]}：${error}`);
      }
    }
  }
  if (errors.length > 0) {
    shortcutError.hidden = false;
    shortcutError.textContent = `快捷键未生效 — ${errors.join('；')}`;
  } else {
    shortcutError.hidden = true;
    shortcutError.textContent = '';
  }
}

function setSettings(
  next: Settings,
  options: { forceSizeInputs?: boolean; skipShortcutRender?: boolean } = {},
): void {
  settings = next;
  renderGeneral(options.forceSizeInputs === true);
  if (!recordingAction && options.skipShortcutRender !== true) {
    renderShortcuts();
  }
}

function stopRecording(rerender = true): void {
  if (recordingAction === null) return;
  window.removeEventListener('keydown', onRecordingKeyDown, true);
  recordingAction = null;
  void api.setShortcutRecording(false).catch((error: unknown) => {
    console.warn(
      '[MiguDesktop Settings] Failed to resume global shortcuts:',
      errorText(error),
    );
  });
  if (rerender) renderShortcuts();
}

function startRecording(action: ShortcutAction): void {
  if (!settings) return;
  if (recordingAction === action) {
    stopRecording(true);
    return;
  }
  if (recordingAction !== null) stopRecording(false);
  recordingAction = action;
  renderShortcuts();
  const button = shortcutList.querySelector<HTMLButtonElement>(
    `button[data-action="${action}"]`,
  );
  button?.focus({ preventScroll: true });
  void api.setShortcutRecording(true).catch((error: unknown) => {
    console.warn(
      '[MiguDesktop Settings] Failed to suspend global shortcuts:',
      errorText(error),
    );
  });
  window.addEventListener('keydown', onRecordingKeyDown, true);
}

function isModifierOnlyEvent(event: KeyboardEvent): boolean {
  if (MODIFIER_KEY_NAMES.has(event.key)) return true;
  return /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/.test(event.code);
}

function onRecordingKeyDown(event: KeyboardEvent): void {
  if (recordingAction === null) return;
  event.preventDefault();
  event.stopPropagation();

  if (event.key === 'Escape' || event.code === 'Escape') {
    stopRecording(true);
    return;
  }

  if (event.key === 'Backspace') {
    const action = recordingAction;
    stopRecording(true);
    void applyShortcut(action, '');
    return;
  }

  if (isModifierOnlyEvent(event)) {
    return;
  }

  const accelerator = keyboardEventToAccelerator(event, appInfo?.platform);
  if (!accelerator) {
    const hint = shortcutList.querySelector<HTMLElement>(
      `button[data-action="${recordingAction}"] .accel-text`,
    );
    if (hint) hint.textContent = '不支持的按键，请重试…';
    return;
  }

  const action = recordingAction;
  stopRecording(true);
  void applyShortcut(action, accelerator);
}

async function applyShortcut(
  action: ShortcutAction,
  accelerator: string,
): Promise<void> {
  if (!settings) return;
  try {
    const result = await api.setShortcut(action, accelerator);
    shortcutStatuses = result.statuses;
    setSettings(result.settings);
    const label = SHORTCUT_LABELS[action];
    if (result.status?.error) {
      showToast(result.status.error);
    } else if (!accelerator) {
      showToast(`${label} 快捷键已清空`);
    } else if (result.status?.registered) {
      showToast(
        `${label} 已设置为 ${formatAcceleratorForDisplay(
          result.status.accelerator || accelerator,
          appInfo?.platform,
        )}`,
      );
    } else if (!result.settings.shortcuts.enabled) {
      showToast('已保存；全局快捷键当前处于停用状态');
    } else {
      showToast(`${label} 快捷键已保存`);
    }
  } catch (error) {
    if (recordingAction === null) renderShortcuts();
    showToast(`保存快捷键失败：${errorText(error)}`);
  }
}

async function handleShortcutsToggle(): Promise<void> {
  if (!settings) return;
  const enabled = shortcutsSwitch.checked;
  shortcutsSwitch.disabled = true;
  try {
    const result = await api.setShortcutsEnabled(enabled);
    shortcutStatuses = result.statuses;
    setSettings(result.settings);
    showToast(enabled ? '已启用全局快捷键' : '已停用全局快捷键');
  } catch (error) {
    setSettings(settings);
    showToast(`切换全局快捷键失败：${errorText(error)}`);
  } finally {
    shortcutsSwitch.disabled = false;
  }
}

async function handleResetShortcuts(): Promise<void> {
  if (!settings) return;
  stopRecording(false);
  resetShortcutsBtn.disabled = true;
  try {
    const result = await api.resetShortcuts();
    shortcutStatuses = result.statuses;
    setSettings(result.settings);
    showToast('已恢复默认快捷键');
  } catch (error) {
    renderShortcuts();
    showToast(`恢复默认快捷键失败：${errorText(error)}`);
  } finally {
    resetShortcutsBtn.disabled = false;
  }
}

async function handleCloseActionChange(value: CloseAction): Promise<void> {
  if (!settings || settings.closeAction === value) return;
  try {
    const updated = await api.setCloseAction(value);
    setSettings(updated);
    showToast(
      value === 'quit'
        ? '关窗行为已设置为：直接退出程序'
        : '关窗行为已设置为：最小化到系统托盘',
    );
  } catch (error) {
    setSettings(settings);
    showToast(`保存关窗行为失败：${errorText(error)}`);
  }
}

async function handleStartupToggle(): Promise<void> {
  if (!settings) return;
  const enabled = startupSwitch.checked;
  startupSwitch.disabled = true;
  try {
    const result = await api.setLaunchAtStartup(enabled);
    setSettings(result.settings);
    showToast(
      result.message ||
        (enabled ? '已启用开机自动启动' : '已关闭开机自动启动'),
    );
  } catch (error) {
    setSettings(settings);
    showToast(`设置开机自动启动失败：${errorText(error)}`);
  } finally {
    startupSwitch.disabled = false;
  }
}

async function handleAutoUpdateToggle(): Promise<void> {
  if (!settings) return;
  const enabled = autoUpdateSwitch.checked;
  autoUpdateSwitch.disabled = true;
  try {
    const updated = await api.setAutoCheckUpdates(enabled);
    setSettings(updated);
    showToast(
      enabled ? '已开启启动时自动检查更新' : '已关闭启动时自动检查更新',
    );
  } catch (error) {
    setSettings(settings);
    showToast(`保存自动检查设置失败：${errorText(error)}`);
  } finally {
    autoUpdateSwitch.disabled = false;
  }
}

async function handleAudioQualityChange(value: unknown): Promise<void> {
  if (!settings) return;
  const quality = sanitizeAudioQuality(value);
  if (settings.audioQuality === quality) return;
  audioQualityRadios.forEach((radio) => {
    radio.disabled = true;
  });
  try {
    const updated = await api.setAudioQuality(quality);
    setSettings(updated);
    showToast(`默认播放音质已设为 ${getAudioQualityMeta(quality).label}`);
  } catch (error) {
    setSettings(settings);
    showToast(`保存默认播放音质失败：${errorText(error)}`);
  } finally {
    audioQualityRadios.forEach((radio) => {
      radio.disabled = false;
    });
  }
}

function onAudioQualityRadioChange(radio: HTMLInputElement): void {
  if (!radio.checked) return;
  const quality: AudioQuality = sanitizeAudioQuality(radio.value);
  void handleAudioQualityChange(quality);
}

async function handleApplySize(): Promise<void> {
  if (!settings) return;
  const widthText = boundsWidth.value.trim();
  const heightText = boundsHeight.value.trim();
  const width = widthText === '' ? Number.NaN : Number(widthText);
  const height = heightText === '' ? Number.NaN : Number(heightText);

  applySizeBtn.disabled = true;
  showSizeMessage('', null);
  try {
    const result = await api.applyWindowSize({ width, height });
    if (!result.ok) {
      const message = result.error || '无法应用该窗口尺寸';
      showSizeMessage(message, 'error');
      showToast(message);
      return;
    }
    setSettings(result.settings, { forceSizeInputs: true });
    const message = `主窗口尺寸已应用为 ${result.bounds.width} × ${result.bounds.height}`;
    showSizeMessage(message, 'success');
    showToast(message);
  } catch (error) {
    const message = `应用窗口尺寸失败：${errorText(error)}`;
    showSizeMessage(message, 'error');
    showToast(message);
    setSettings(settings, { forceSizeInputs: true });
  } finally {
    applySizeBtn.disabled = false;
  }
}

async function handleResetSize(): Promise<void> {
  if (!settings) return;
  resetSizeBtn.disabled = true;
  showSizeMessage('', null);
  try {
    const result = await api.resetWindowBounds();
    setSettings(result.settings, { forceSizeInputs: true });
    if (!result.ok) {
      const message = result.error || '恢复默认窗口尺寸失败';
      showSizeMessage(message, 'error');
      showToast(message);
      return;
    }
    const message = `已恢复默认主窗口尺寸 ${result.bounds.width} × ${result.bounds.height}`;
    showSizeMessage(message, 'success');
    showToast(message);
  } catch (error) {
    const message = `恢复默认窗口尺寸失败：${errorText(error)}`;
    showSizeMessage(message, 'error');
    showToast(message);
    setSettings(settings, { forceSizeInputs: true });
  } finally {
    resetSizeBtn.disabled = false;
  }
}

function setVersionLine(mainText: string, subText?: string): void {
  updateVersionLine.replaceChildren(document.createTextNode(mainText));
  if (subText) {
    const sub = document.createElement('span');
    sub.textContent = subText;
    updateVersionLine.append(sub);
  }
}

function renderUpdateNotes(notes: string): void {
  renderUpdateNotesInto(updateNotes, notes);
}

function resetUpdateDetails(): void {
  updateDetails.hidden = true;
  updateVersionLine.hidden = true;
  updateNotes.hidden = true;
  updateNotes.replaceChildren();
  downloadProgress.hidden = true;
  updatePrimaryBtn.hidden = true;
  openReleaseBtn.hidden = true;
  dismissUpdateBtn.hidden = true;
  showUpdateBtn.hidden = true;
  updatePrimaryBtn.disabled = false;
  openReleaseBtn.disabled = false;
}

function renderUpdater(): void {
  const state = updaterState;
  resetUpdateDetails();

  if (!state) {
    updatePanel.dataset.status = 'idle';
    updateText.textContent = '尚未检查更新';
    checkUpdateBtn.disabled = false;
    checkUpdateBtn.textContent = '检查新版本';
    return;
  }

  updatePanel.dataset.status = state.status;
  const busy = state.status === 'checking' || state.status === 'downloading';
  checkUpdateBtn.disabled = busy;
  checkUpdateBtn.textContent =
    state.status === 'checking' ? '检查中…' : '检查新版本';

  switch (state.status) {
    case 'idle':
      updateText.textContent = '尚未检查更新';
      break;
    case 'checking':
      updateText.textContent = '正在检查 GitHub Releases…';
      break;
    case 'not-available':
      updateText.textContent = `当前已是最新版本（v${
        state.latestVersion ?? state.currentVersion
      }）`;
      break;
    case 'available': {
      if (
        dismissedVersion !== null &&
        dismissedVersion === state.latestVersion
      ) {
        updateText.textContent = `发现新版本 v${state.latestVersion}，已暂缓提醒`;
        showUpdateBtn.hidden = false;
        break;
      }
      updateText.textContent = '发现新版本';
      updateDetails.hidden = false;
      updateVersionLine.hidden = false;
      setVersionLine(
        `新版本 v${state.latestVersion ?? ''}`,
        `当前版本 v${state.currentVersion}`,
      );
      if (state.releaseNotes.trim()) {
        renderUpdateNotes(state.releaseNotes);
        updateNotes.hidden = false;
      }
      updatePrimaryBtn.hidden = false;
      updatePrimaryBtn.textContent = '立即下载并安装';
      updatePrimaryBtn.disabled = false;
      openReleaseBtn.hidden = false;
      dismissUpdateBtn.hidden = false;
      break;
    }
    case 'downloading': {
      const percent = Math.min(
        100,
        Math.max(0, Math.round(state.progressPercent)),
      );
      updateText.textContent = `正在下载更新 v${state.latestVersion ?? ''}…`;
      updateDetails.hidden = false;
      if (state.releaseNotes.trim()) {
        renderUpdateNotes(state.releaseNotes);
        updateNotes.hidden = false;
      }
      downloadProgress.hidden = false;
      downloadProgressFill.style.width = `${percent}%`;
      downloadProgressLabel.textContent = `${percent}%`;
      openReleaseBtn.hidden = false;
      break;
    }
    case 'downloaded':
      updateText.textContent = `更新 v${state.latestVersion ?? ''} 已下载完成，重启即可安装`;
      updateDetails.hidden = false;
      if (state.releaseNotes.trim()) {
        renderUpdateNotes(state.releaseNotes);
        updateNotes.hidden = false;
      }
      updatePrimaryBtn.hidden = false;
      updatePrimaryBtn.textContent = '重启并安装';
      updatePrimaryBtn.disabled = false;
      openReleaseBtn.hidden = false;
      break;
    case 'error':
      updateText.textContent = state.errorMessage || '检查更新失败';
      updateDetails.hidden = false;
      openReleaseBtn.hidden = false;
      break;
  }

  if (!updateDetails.hidden) {
    updateDetails.hidden =
      updateVersionLine.hidden &&
      updateNotes.hidden &&
      downloadProgress.hidden &&
      updatePrimaryBtn.hidden &&
      openReleaseBtn.hidden &&
      dismissUpdateBtn.hidden;
  }
}

function handleUpdaterState(next: UpdateState): void {
  updaterState = next;
  renderUpdater();
}

async function handleCheckUpdates(): Promise<void> {
  dismissedVersion = null;
  checkUpdateBtn.disabled = true;
  checkUpdateBtn.textContent = '检查中…';
  try {
    const state = await api.checkForUpdates();
    handleUpdaterState(state);
    if (state.status === 'available') {
      showToast(`发现新版本 v${state.latestVersion ?? ''}`);
    } else if (state.status === 'not-available') {
      showToast('当前已是最新版本');
    } else if (state.status === 'error') {
      showToast(state.errorMessage || '检查更新失败');
    }
  } catch (error) {
    const message = `检查更新失败：${errorText(error)}`;
    try {
      handleUpdaterState(await api.getUpdaterState());
    } catch {
      const fallback: UpdateState = updaterState ?? {
        status: 'idle',
        currentVersion:
          appInfo?.version ?? currentVersion.textContent?.replace(/^v/, '') ?? '0.1.0',
        latestVersion: null,
        releaseNotes: '',
        releaseUrl: '',
        progressPercent: 0,
        errorMessage: '',
        checkedAt: null,
      };
      handleUpdaterState({ ...fallback, status: 'error', errorMessage: message });
    }
    showToast(message);
  } finally {
    renderUpdater();
  }
}

async function handleUpdatePrimary(): Promise<void> {
  const state = updaterState;
  if (!state) return;
  updatePrimaryBtn.disabled = true;
  try {
    if (state.status === 'available') {
      const next = await api.downloadUpdate();
      handleUpdaterState(next);
      if (next.status === 'error') {
        showToast(next.errorMessage || '下载更新失败');
      } else if (next.status === 'downloaded') {
        showToast('更新已下载，点击“重启并安装”完成更新');
      }
    } else if (state.status === 'downloaded') {
      const installing = await api.installUpdate();
      if (installing) {
        showToast('正在退出并安装更新…');
      } else {
        showToast('无法启动安装程序，请在浏览器打开 Release 页手动下载');
      }
    }
  } catch (error) {
    showToast(`更新操作失败：${errorText(error)}`);
  } finally {
    updatePrimaryBtn.disabled = false;
  }
}

async function handleOpenRelease(): Promise<void> {
  try {
    await api.openReleasePage();
  } catch (error) {
    showToast(`无法打开 Release 页面：${errorText(error)}`);
  }
}

function openClearModal(): void {
  modalOpen = true;
  clearModal.hidden = false;
  clearConfirmBtn.disabled = false;
  clearConfirmBtn.textContent = '确认清除';
  clearModalDialog.focus();
}

function closeClearModal(): void {
  modalOpen = false;
  clearModal.hidden = true;
  clearConfirmBtn.disabled = false;
  clearConfirmBtn.textContent = '确认清除';
}

async function handleConfirmClear(): Promise<void> {
  clearConfirmBtn.disabled = true;
  clearConfirmBtn.textContent = '正在清除…';
  clearCacheBtn.disabled = true;
  try {
    const result = await api.clearWebData();
    closeClearModal();
    if (result.success) {
      showToast('已清除缓存与登录状态，正在重新加载官方页面');
    } else {
      showToast(`清除缓存失败：${result.error ?? '未知错误'}`);
    }
  } catch (error) {
    closeClearModal();
    showToast(`清除缓存失败：${errorText(error)}`);
  } finally {
    clearConfirmBtn.disabled = false;
    clearConfirmBtn.textContent = '确认清除';
    clearCacheBtn.disabled = false;
  }
}

async function handleOpenRepository(): Promise<void> {
  try {
    await api.openRepository();
  } catch (error) {
    showToast(`无法打开 GitHub 仓库：${errorText(error)}`);
  }
}

function bindEvents(): void {
  for (const radio of themeRadios) {
    radio.addEventListener('change', async () => {
      if (!radio.checked) return;
      try {
        setSettings(await api.setTheme(radio.value as Settings['theme']));
      } catch (error) {
        if (settings) setSettings(settings);
        showToast(`外观设置失败：${errorText(error)}`);
      }
    });
  }
  for (const radio of closeRadios) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      if (radio.value === 'quit' || radio.value === 'minimize-to-tray') {
        void handleCloseActionChange(radio.value);
      }
    });
  }

  startupSwitch.addEventListener('change', () => {
    void handleStartupToggle();
  });
  autoUpdateSwitch.addEventListener('change', () => {
    void handleAutoUpdateToggle();
  });
  for (const radio of audioQualityRadios) {
    radio.addEventListener('change', () => {
      onAudioQualityRadioChange(radio);
    });
  }
  shortcutsSwitch.addEventListener('change', () => {
    void handleShortcutsToggle();
  });
  resetShortcutsBtn.addEventListener('click', () => {
    void handleResetShortcuts();
  });

  lyricsVisibleSwitch.addEventListener('change', () => {
    const visible = lyricsVisibleSwitch.checked;
    void updateLyrics(
      { visible },
      visible ? '已显示桌面歌词' : '已隐藏桌面歌词',
    );
  });
  lyricsLockedSwitch.addEventListener('change', () => {
    const locked = lyricsLockedSwitch.checked;
    void updateLyrics(
      { locked },
      locked ? '已锁定桌面歌词（鼠标穿透）' : '已解锁桌面歌词',
    );
  });
  for (const radio of lyricsSurfaceRadios) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      const surface = radio.value === 'taskbar' ? 'taskbar' : 'floating';
      void updateLyrics(
        { surface, visible: true },
        surface === 'taskbar' ? '已切换为任务栏歌词' : '已切换为悬浮桌面歌词',
      );
    });
  }
  for (const radio of taskbarAlignRadios) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      const taskbarAlign = radio.value === 'right' ? 'right' : 'left';
      void updateLyrics({ taskbarAlign, taskbarOffsetX: null });
    });
  }
  resetTaskbarPosBtn.addEventListener('click', () => {
    void updateLyrics({ taskbarOffsetX: null }, '已重置任务栏歌词位置');
  });
  for (const radio of lyricsModeRadios) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      void updateLyrics({
        mode: radio.value === 'single' ? 'single' : 'double',
      });
    });
  }
  lyricsFontSize.addEventListener('input', () => {
    const value = Math.min(
      44,
      Math.max(20, Math.round(Number(lyricsFontSize.value) || 28)),
    );
    lyricsFontSizeValue.textContent = `${value}px`;
  });
  lyricsFontSize.addEventListener('change', () => {
    const value = Math.min(
      44,
      Math.max(20, Math.round(Number(lyricsFontSize.value) || 28)),
    );
    void updateLyrics({ fontSize: value });
  });
  for (const swatch of lyricsColorSwatches) {
    swatch.addEventListener('click', () => {
      const color = (swatch.dataset.color ?? '').trim();
      if (!color) return;
      void updateLyrics({ accentColor: color });
    });
  }

  applySizeBtn.addEventListener('click', () => {
    void handleApplySize();
  });
  resetSizeBtn.addEventListener('click', () => {
    void handleResetSize();
  });
  boundsWidth.addEventListener('input', () => showSizeMessage('', null));
  boundsHeight.addEventListener('input', () => showSizeMessage('', null));
  for (const input of [boundsWidth, boundsHeight]) {
    input.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        void handleApplySize();
      }
    });
  }

  checkUpdateBtn.addEventListener('click', () => {
    void handleCheckUpdates();
  });
  updatePrimaryBtn.addEventListener('click', () => {
    void handleUpdatePrimary();
  });
  openReleaseBtn.addEventListener('click', () => {
    void handleOpenRelease();
  });
  dismissUpdateBtn.addEventListener('click', () => {
    if (!updaterState) return;
    dismissedVersion = updaterState.latestVersion;
    renderUpdater();
  });
  showUpdateBtn.addEventListener('click', () => {
    dismissedVersion = null;
    renderUpdater();
  });

  clearCacheBtn.addEventListener('click', () => openClearModal());
  clearCancelBtn.addEventListener('click', () => closeClearModal());
  clearConfirmBtn.addEventListener('click', () => {
    void handleConfirmClear();
  });
  clearModal.addEventListener('click', (event: MouseEvent) => {
    if (event.target === clearModal) closeClearModal();
  });

  openRepoBtn.addEventListener('click', () => {
    void handleOpenRepository();
  });

  // Cancel shortcut recording when focus leaves the window or the user clicks
  // outside the shortcut list.
  window.addEventListener('blur', () => {
    if (recordingAction !== null) stopRecording(true);
  });
  document.addEventListener(
    'pointerdown',
    (event: PointerEvent) => {
      if (recordingAction === null) return;
      const target = event.target;
      if (target instanceof Element && target.closest('#shortcut-list')) return;
      stopRecording(true);
    },
    true,
  );

  window.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape' && modalOpen) {
      event.preventDefault();
      closeClearModal();
    }
  });
}

async function init(): Promise<void> {
  api.onSettingsChanged((next) => {
    if (!initialized) {
      pendingSettings = next;
      return;
    }
    setSettings(next);
  });
  api.onShortcutStatuses((statuses) => {
    if (!initialized) {
      pendingShortcutStatuses = statuses;
      return;
    }
    shortcutStatuses = statuses;
    if (recordingAction === null) renderShortcuts();
  });
  api.onUpdaterState((state) => {
    if (!initialized) {
      pendingUpdaterState = state;
      return;
    }
    handleUpdaterState(state);
  });

  const [info, initialSettings, initialStatuses, initialUpdater] =
    await Promise.all([
      api.getAppInfo(),
      api.getSettings(),
      api.getShortcutStatuses(),
      api.getUpdaterState(),
    ]);

  appInfo = info;
  if (info.platform === 'darwin') {
    document.querySelectorAll<HTMLElement>('[data-windows-only]').forEach((element) => {
      element.hidden = true;
    });
  }
  settings = pendingSettings ?? initialSettings;
  shortcutStatuses = pendingShortcutStatuses ?? initialStatuses;
  updaterState = pendingUpdaterState ?? initialUpdater;
  initialized = true;

  renderAppInfo();
  renderGeneral(true);
  renderShortcuts();
  renderUpdater();
}

bindEvents();
void init().catch((error: unknown) => {
  showToast(`加载设置失败：${errorText(error)}`, 6000);
});
