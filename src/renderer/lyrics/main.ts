import {
  LYRICS_FONT_SIZE_MAX,
  LYRICS_FONT_SIZE_MIN,
  createDefaultLyricsSettings,
  createIdleLyricsState,
  createIdlePlaybackState,
} from '../../shared/defaults';
import type { LyricsApi, Unsubscribe } from '../../shared/ipc';
import { findActiveLyricIndex } from '../../shared/lrc-parser';
import type {
  LyricsCommand,
  LyricsSettings,
  LyricsState,
  PlaybackState,
  TaskbarTheme,
} from '../../shared/types';
import {
  createDragController,
  type DragController,
} from './drag-controller';
import { createScrollController } from './scroll-controller';
import { createTaskbarHoverController } from './taskbar-hover';

declare global {
  interface Window {
    miguLyrics: LyricsApi;
  }
}

const api = window.miguLyrics;
const THEME_STORAGE_KEY = 'migudesktop:lyrics-theme';

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing Lyrics Window element: #${id}`);
  return element as T;
}

const root = byId<HTMLDivElement>('lyrics-root');
const card = document.querySelector<HTMLDivElement>('.lyrics-card')!;
const cover = byId<HTMLDivElement>('cover');
const coverImg = byId<HTMLImageElement>('cover-img');
const currentLineWrap = byId<HTMLDivElement>('lyric-current');
const currentLineText = byId<HTMLSpanElement>('lyric-current-text');
const nextLine = byId<HTMLDivElement>('lyric-next');
const nextLineText = byId<HTMLSpanElement>('lyric-next-text');
const progressFill = byId<HTMLDivElement>('progress-fill');
const prevBtn = byId<HTMLButtonElement>('prev-btn');
const playBtn = byId<HTMLButtonElement>('play-btn');
const nextBtn = byId<HTMLButtonElement>('next-btn');
const fontDownBtn = byId<HTMLButtonElement>('font-down-btn');
const fontUpBtn = byId<HTMLButtonElement>('font-up-btn');
const modeBtn = byId<HTMLButtonElement>('mode-btn');
const surfaceBtn = byId<HTMLButtonElement>('surface-btn');
if (!api.supportsTaskbar) surfaceBtn.style.display = 'none';
const themeBtn = byId<HTMLButtonElement>('theme-btn');
const lockBtn = byId<HTMLButtonElement>('lock-btn');
const closeBtn = byId<HTMLButtonElement>('close-btn');
const playIcon = playBtn.querySelector<SVGElement>('.ico-play');
const pauseIcon = playBtn.querySelector<SVGElement>('.ico-pause');
const moonIcon = themeBtn.querySelector<SVGElement>('.ico-moon');
const sunIcon = themeBtn.querySelector<SVGElement>('.ico-sun');

let lyricsState: LyricsState = createIdleLyricsState();
let playback: PlaybackState = createIdlePlaybackState();
let lyricsSettings: LyricsSettings = createDefaultLyricsSettings();
let manualTheme: 'light' | 'dark' | null = loadSavedThemePreference();
let taskbarTheme: TaskbarTheme | null = null;
let currentTheme: 'light' | 'dark' = manualTheme ?? detectOsTheme();
let loadedCoverUrl = '';
let failedCoverUrl = '';
let lastRenderedActiveKey = '';
let lastRenderedCurrentText: string | null = null;
let lastRenderedNextText: string | null = null;
let lastSweepValue = '';
let lastProgressWidth = '';
let rafId: number | null = null;
let lastProgressUpdateAt = 0;
let layoutRefreshRaf: number | null = null;
let disposed = false;
let unsubscribeLyrics: Unsubscribe | null = null;
let unsubscribePlayback: Unsubscribe | null = null;
let unsubscribeSettings: Unsubscribe | null = null;
let unsubscribeTaskbarTheme: Unsubscribe | null = null;
let unsubscribeThemeMedia: (() => void) | null = null;
const uiEvents = new AbortController();

function loadSavedThemePreference(): 'light' | 'dark' | null {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Storage may be unavailable in restricted sessions.
  }
  return null;
}

function detectOsTheme(): 'light' | 'dark' {
  try {
    if (
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    // Fall through to light.
  }
  return 'light';
}

function resolveEnvironmentTheme(): 'light' | 'dark' {
  if (lyricsSettings.surface === 'taskbar' && taskbarTheme) {
    return taskbarTheme;
  }
  return detectOsTheme();
}

function watchOsThemeChanges(): void {
  if (unsubscribeThemeMedia) return;
  try {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    if (typeof media.addEventListener !== 'function') return;
    const listener = (): void => {
      if (!manualTheme) applyTheme();
    };
    media.addEventListener('change', listener);
    unsubscribeThemeMedia = () => media.removeEventListener('change', listener);
  } catch {
    // Theme change media query is a best-effort enhancement.
  }
}

function saveTheme(theme: 'light' | 'dark'): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage may be unavailable in restricted sessions.
  }
}

function warn(message: string, error: unknown): void {
  const detail = error instanceof Error ? error.message : String(error);
  console.warn(`[MiguDesktop Lyrics] ${message}: ${detail}`);
}

function runCommand(command: LyricsCommand): void {
  void api.command(command).catch((error: unknown) => {
    warn(`IPC command "${command}" failed`, error);
  });
}

function effectiveTime(): number {
  const base = Number.isFinite(playback.currentTime)
    ? Math.max(0, playback.currentTime)
    : 0;
  if (!playback.isPlaying) return base;
  const updatedAt =
    Number.isFinite(playback.updatedAt) && playback.updatedAt > 0
      ? playback.updatedAt
      : Date.now();
  let time = base + Math.max(0, (Date.now() - updatedAt) / 1000);
  if (Number.isFinite(playback.duration) && playback.duration > 0) {
    time = Math.min(playback.duration, time);
  }
  return time;
}

function resolvePlayedColor(accent: string, theme: 'light' | 'dark'): string {
  const normalized = accent.trim().toLowerCase();
  // Pure white accent is unreadable on light frosted glass; map to crisp ink.
  if (theme === 'light' && (normalized === '#ffffff' || normalized === '#fff')) {
    return '#1d2129';
  }
  if (theme === 'light' && normalized === '#fbbf24') {
    return '#d97706';
  }
  if (theme === 'light' && normalized === '#38bdf8') {
    return '#0284c7';
  }
  return accent;
}

function applyTheme(): void {
  currentTheme = manualTheme ?? resolveEnvironmentTheme();
  root.dataset.theme = currentTheme;
  moonIcon?.toggleAttribute('hidden', currentTheme === 'dark');
  sunIcon?.toggleAttribute('hidden', currentTheme !== 'dark');
  const nextLabel = currentTheme === 'dark' ? '切换浅色毛玻璃' : '切换深色毛玻璃';
  themeBtn.title = nextLabel;
  themeBtn.setAttribute('aria-label', nextLabel);
  root.style.setProperty(
    '--lyric-played',
    resolvePlayedColor(lyricsSettings.accentColor, currentTheme),
  );
}

function renderCover(url: string): void {
  const desired = url.trim();
  if (!desired) {
    loadedCoverUrl = '';
    failedCoverUrl = '';
    cover.classList.remove('has-image');
    coverImg.removeAttribute('src');
    return;
  }
  if (desired === failedCoverUrl) {
    cover.classList.remove('has-image');
    return;
  }
  if (desired !== loadedCoverUrl) {
    loadedCoverUrl = desired;
    coverImg.src = desired;
  }
}

function setLineText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function setNextLineText(text: string): void {
  setLineText(nextLineText, text);
  const empty = text.length === 0;
  if (nextLine.hidden !== empty) nextLine.hidden = empty;
  nextLine.classList.toggle('is-empty', empty);
}

function triggerLineGlide(key: string): void {
  if (key === lastRenderedActiveKey) return;
  lastRenderedActiveKey = key;
  currentLineWrap.classList.remove('is-entering');
  // Force reflow so the glide keyframe replays cleanly on each new lyric line.
  void currentLineWrap.offsetWidth;
  currentLineWrap.classList.add('is-entering');
}

function setSweepPercent(percent: number): void {
  const clamped = Math.min(100, Math.max(0, percent));
  const value = `${clamped.toFixed(1)}%`;
  if (value === lastSweepValue) return;
  lastSweepValue = value;
  currentLineText.style.setProperty('--sweep', value);
}

function updateTrackProgress(nowTime: number): void {
  const now = performance.now();
  if (now - lastProgressUpdateAt < 180) return;
  lastProgressUpdateAt = now;
  const ratio =
    playback.duration > 0 && Number.isFinite(playback.duration)
      ? Math.min(1, Math.max(0, nowTime / playback.duration))
      : 0;
  const value = `${(ratio * 100).toFixed(1)}%`;
  if (value === lastProgressWidth) return;
  lastProgressWidth = value;
  progressFill.style.width = value;
}

const scrollController = createScrollController({
  elements: {
    card,
    currentLine: currentLineWrap,
    currentText: currentLineText,
    nextLine,
    nextText: nextLineText,
  },
  onNeedsRefresh: () => scheduleLayoutRefresh(),
});

let dragController: DragController | null = null;
const taskbarHover = createTaskbarHoverController({
  card,
  api,
  getSurface: () => lyricsSettings.surface,
  isLocked: () => lyricsSettings.locked,
  isDragging: () => dragController?.isDragging() === true,
  onLayoutChanged: () => {
    scrollController.markDirty();
    scheduleLayoutRefresh();
  },
});
dragController = createDragController({
  card,
  api,
  isLocked: () => lyricsSettings.locked,
  windowTarget: window,
  onDragFinished: (event) => {
    taskbarHover.syncMode(
      event ? { clientX: event.clientX, clientY: event.clientY } : null,
    );
  },
});

function renderLyricsFrame(frameNow: number = performance.now()): void {
  if (disposed) return;
  const title = (lyricsState.title || playback.title).trim();
  const artist = (lyricsState.artist || playback.artist).trim();
  const nowTime = effectiveTime();
  updateTrackProgress(nowTime);

  let currentText = '';
  let nextText = '';
  let sweepPercent = 100;
  let syncActive = false;
  let activeIndex = -1;

  if (lyricsState.status === 'idle' && !title) {
    currentText = 'MiguDesktop · 等待播放';
    nextText = '打开咪咕音乐播放任意歌曲即可同步歌词';
    lastRenderedActiveKey = 'idle';
  } else if (lyricsState.status === 'empty') {
    const headline = `${title}${artist ? ` - ${artist}` : ''}`;
    triggerLineGlide(`empty:${headline}`);
    currentText = headline;
    nextText = '纯音乐 · 暂无歌词';
  } else if (lyricsState.status === 'loading') {
    const headline = `${title}${artist ? ` - ${artist}` : ''}`;
    triggerLineGlide(`loading:${headline}`);
    currentText = headline;
    nextText = '正在同步歌词…';
  } else if (lyricsState.status === 'ready' && lyricsState.lines.length > 0) {
    const lines = lyricsState.lines;
    activeIndex = findActiveLyricIndex(lines, nowTime);
    if (activeIndex < 0) {
      const firstText = lines[0]?.text ?? '';
      triggerLineGlide(`pre:${lyricsState.trackKey}:${firstText}`);
      currentText = firstText;
      nextText = lines[1]?.text ?? '';
      // Pre-intro: keep line subtly unplayed before first timestamp hits.
      sweepPercent = 0;
    } else {
      const active = lines[activeIndex]!;
      const upcoming = lines[activeIndex + 1];
      triggerLineGlide(`${lyricsState.trackKey}:${activeIndex}:${active.text}`);
      currentText = active.text;
      nextText = upcoming?.text ?? '';

      const rawDuration = upcoming
        ? upcoming.time - active.time
        : playback.duration > active.time
          ? Math.min(8, playback.duration - active.time)
          : 4;
      const lineDuration = Math.min(14, Math.max(0.6, rawDuration));
      const sweep = ((nowTime - active.time) / lineDuration) * 100;
      sweepPercent = sweep;
      syncActive = playback.isPlaying === true;
    }
  } else {
    const fallback = title
      ? `${title}${artist ? ` - ${artist}` : ''}`
      : 'MiguDesktop · 等待播放';
    triggerLineGlide(`fallback:${fallback}`);
    currentText = fallback;
    nextText = '';
  }

  const currentChanged = lastRenderedCurrentText !== currentText;
  const nextChanged = lastRenderedNextText !== nextText;
  if (currentChanged) setLineText(currentLineText, currentText);
  if (nextChanged) setNextLineText(nextText);
  lastRenderedCurrentText = currentText;
  lastRenderedNextText = nextText;
  setSweepPercent(sweepPercent);

  const lineIdentity = `${lyricsState.status}|${lyricsState.trackKey}|${activeIndex}`;
  const currentKey = `${syncActive ? 'sync' : 'static'}|${lineIdentity}|${currentText}`;
  const nextKey = `next|${lineIdentity}|${nextText}`;

  if (currentChanged) scrollController.resetCurrent();
  if (nextChanged) scrollController.resetNext();
  scrollController.update({
    now: frameNow,
    currentKey,
    nextKey,
    currentSyncActive: syncActive,
    sweepRatio: Math.min(1, Math.max(0, sweepPercent / 100)),
  });
}

function shouldRunLyricAnimation(): boolean {
  if (disposed || document.hidden) return false;
  if (playback.isPlaying === true && lyricsState.status === 'ready') return true;
  if (scrollController.isReducedMotion()) return false;
  return scrollController.isAnyOverflowing();
}

function syncAnimationLoop(): void {
  if (disposed) return;
  const shouldAnimate = shouldRunLyricAnimation();
  if (shouldAnimate && rafId === null) {
    const tick = (timestamp: number): void => {
      rafId = null;
      if (!shouldRunLyricAnimation()) return;
      renderLyricsFrame(timestamp);
      if (shouldRunLyricAnimation()) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
  } else if (!shouldAnimate && rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function scheduleLayoutRefresh(): void {
  if (disposed) return;
  scrollController.markDirty();
  if (layoutRefreshRaf !== null) return;
  layoutRefreshRaf = window.requestAnimationFrame(() => {
    layoutRefreshRaf = null;
    if (disposed) return;
    renderLyricsFrame();
    syncAnimationLoop();
  });
}

function renderPlaybackControls(): void {
  const playing = playback.isPlaying === true;
  root.dataset.playing = playing ? 'true' : 'false';
  playIcon?.toggleAttribute('hidden', playing);
  pauseIcon?.toggleAttribute('hidden', !playing);
  const playLabel = playing ? '暂停' : '播放';
  playBtn.title = playLabel;
  playBtn.setAttribute('aria-label', playLabel);

  const controllable =
    playback.canControl === true && lyricsState.status !== 'idle';
  prevBtn.disabled = !controllable;
  playBtn.disabled = !controllable;
  nextBtn.disabled = !controllable;
  renderCover(playback.coverUrl);
}

function applySettings(): void {
  const settings = lyricsSettings;
  const isTaskbar = settings.surface === 'taskbar';
  root.dataset.surface = isTaskbar ? 'taskbar' : 'floating';
  root.dataset.mode = settings.mode === 'single' ? 'single' : 'double';
  root.dataset.locked = settings.locked ? 'true' : 'false';
  root.style.setProperty('--lyric-accent', settings.accentColor);
  root.style.setProperty('--lyric-font-size', `${settings.fontSize}px`);
  applyTheme();

  fontDownBtn.disabled = settings.fontSize <= LYRICS_FONT_SIZE_MIN;
  fontUpBtn.disabled = settings.fontSize >= LYRICS_FONT_SIZE_MAX;
  modeBtn.textContent = settings.mode === 'single' ? '单' : '双';
  const modeTarget = settings.mode === 'single' ? '双行' : '单行';
  modeBtn.title = `切换为${modeTarget}`;
  modeBtn.setAttribute('aria-label', `切换为${modeTarget}`);
  modeBtn.setAttribute('aria-pressed', settings.mode === 'single' ? 'true' : 'false');
  const surfaceTarget = isTaskbar ? '悬浮桌面歌词' : '任务栏歌词';
  surfaceBtn.title = `切换为${surfaceTarget}`;
  surfaceBtn.setAttribute('aria-label', `切换为${surfaceTarget}`);

  taskbarHover.syncMode();
  scrollController.markDirty();
  renderLyricsFrame();
  syncAnimationLoop();
}

function applyPlayback(state: PlaybackState): void {
  playback = state;
  renderPlaybackControls();
  renderLyricsFrame();
  syncAnimationLoop();
}

function cleanupRenderer(): void {
  if (disposed) return;
  disposed = true;
  unsubscribeLyrics?.();
  unsubscribePlayback?.();
  unsubscribeSettings?.();
  unsubscribeTaskbarTheme?.();
  unsubscribeThemeMedia?.();
  unsubscribeLyrics = null;
  unsubscribePlayback = null;
  unsubscribeSettings = null;
  unsubscribeTaskbarTheme = null;
  unsubscribeThemeMedia = null;
  uiEvents.abort();
  if (rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (layoutRefreshRaf !== null) {
    window.cancelAnimationFrame(layoutRefreshRaf);
    layoutRefreshRaf = null;
  }
  taskbarHover.dispose();
  dragController?.dispose();
  dragController = null;
  scrollController.dispose();
}

const uiListenerOptions: AddEventListenerOptions = {
  signal: uiEvents.signal,
};

coverImg.addEventListener(
  'load',
  () => {
    if (loadedCoverUrl && coverImg.getAttribute('src') === loadedCoverUrl) {
      cover.classList.add('has-image');
    }
  },
  uiListenerOptions,
);

coverImg.addEventListener(
  'error',
  () => {
    if (loadedCoverUrl) {
      failedCoverUrl = loadedCoverUrl;
      loadedCoverUrl = '';
      cover.classList.remove('has-image');
      coverImg.removeAttribute('src');
    }
  },
  uiListenerOptions,
);

prevBtn.addEventListener('click', () => runCommand('previous'), uiListenerOptions);
playBtn.addEventListener(
  'click',
  () => {
    if (!playback.canControl) return;
    playback = {
      ...playback,
      isPlaying: !playback.isPlaying,
      updatedAt: Date.now(),
    };
    renderPlaybackControls();
    renderLyricsFrame();
    syncAnimationLoop();
    runCommand('playPause');
  },
  uiListenerOptions,
);
nextBtn.addEventListener('click', () => runCommand('next'), uiListenerOptions);
fontDownBtn.addEventListener(
  'click',
  () => runCommand('fontDown'),
  uiListenerOptions,
);
fontUpBtn.addEventListener(
  'click',
  () => runCommand('fontUp'),
  uiListenerOptions,
);
modeBtn.addEventListener(
  'click',
  () => runCommand('toggleMode'),
  uiListenerOptions,
);
surfaceBtn.addEventListener(
  'click',
  () => runCommand('toggleSurface'),
  uiListenerOptions,
);
themeBtn.addEventListener(
  'click',
  () => {
    manualTheme = currentTheme === 'light' ? 'dark' : 'light';
    currentTheme = manualTheme;
    saveTheme(manualTheme);
    applyTheme();
  },
  uiListenerOptions,
);
lockBtn.addEventListener('click', () => runCommand('lock'), uiListenerOptions);
closeBtn.addEventListener('click', () => runCommand('close'), uiListenerOptions);
document.addEventListener(
  'visibilitychange',
  () => {
    if (disposed) return;
    if (!document.hidden) {
      taskbarHover.syncMode();
      scrollController.markDirty();
      renderLyricsFrame();
    }
    syncAnimationLoop();
  },
  uiListenerOptions,
);

unsubscribeLyrics = api.onLyricsState((state) => {
  lyricsState = state;
  renderPlaybackControls();
  renderLyricsFrame();
  syncAnimationLoop();
});
unsubscribePlayback = api.onPlaybackChanged((state) => {
  applyPlayback(state);
});
unsubscribeSettings = api.onSettingsChanged((settings) => {
  lyricsSettings = settings;
  applySettings();
});
unsubscribeTaskbarTheme = api.onTaskbarThemeChanged((theme) => {
  taskbarTheme = theme;
  if (!manualTheme) applyTheme();
});

window.addEventListener('beforeunload', cleanupRenderer, { once: true });
watchOsThemeChanges();
applyTheme();

api
  .getSnapshot()
  .then((snapshot) => {
    if (disposed) return;
    lyricsState = snapshot.lyrics;
    playback = snapshot.playback;
    lyricsSettings = snapshot.settings;
    taskbarTheme = snapshot.taskbarTheme ?? null;
    applySettings();
    renderPlaybackControls();
    renderLyricsFrame();
    syncAnimationLoop();
  })
  .catch((error: unknown) => {
    warn('Failed to load initial lyrics snapshot', error);
  });
