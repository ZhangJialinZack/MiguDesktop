import {
  LYRICS_FONT_SIZE_MAX,
  LYRICS_FONT_SIZE_MIN,
  createDefaultLyricsSettings,
  createIdleLyricsState,
  createIdlePlaybackState,
} from '../../shared/defaults';
import type { LyricsApi } from '../../shared/ipc';
import { findActiveLyricIndex } from '../../shared/lrc-parser';
import type {
  LyricsCommand,
  LyricsSettings,
  LyricsState,
  PlaybackState,
} from '../../shared/types';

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
const progressFill = byId<HTMLDivElement>('progress-fill');
const prevBtn = byId<HTMLButtonElement>('prev-btn');
const playBtn = byId<HTMLButtonElement>('play-btn');
const nextBtn = byId<HTMLButtonElement>('next-btn');
const fontDownBtn = byId<HTMLButtonElement>('font-down-btn');
const fontUpBtn = byId<HTMLButtonElement>('font-up-btn');
const modeBtn = byId<HTMLButtonElement>('mode-btn');
const surfaceBtn = byId<HTMLButtonElement>('surface-btn');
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
let currentTheme: 'light' | 'dark' = loadSavedTheme();
let loadedCoverUrl = '';
let failedCoverUrl = '';
let lastRenderedActiveKey = '';
let rafId: number | null = null;
let lastProgressUpdateAt = 0;
let taskbarHovered = false;
let lastMouseThrough: boolean | null = null;

function pushMouseThrough(ignore: boolean): void {
  if (lastMouseThrough === ignore) return;
  lastMouseThrough = ignore;
  api.setMouseThrough(ignore);
}

function setTaskbarHovered(hovered: boolean): void {
  if (taskbarHovered !== hovered) {
    taskbarHovered = hovered;
    card.classList.toggle('is-hovered', hovered);
  }
  if (lyricsSettings.surface === 'taskbar' && !lyricsSettings.locked) {
    pushMouseThrough(!hovered);
  }
}

function loadSavedTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Fall through to OS theme detection.
  }
  if (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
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

coverImg.addEventListener('load', () => {
  if (loadedCoverUrl && coverImg.getAttribute('src') === loadedCoverUrl) {
    cover.classList.add('has-image');
  }
});

coverImg.addEventListener('error', () => {
  if (loadedCoverUrl) {
    failedCoverUrl = loadedCoverUrl;
    loadedCoverUrl = '';
    cover.classList.remove('has-image');
    coverImg.removeAttribute('src');
  }
});

function setLineText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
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
  currentLineText.style.setProperty('--sweep', `${clamped.toFixed(1)}%`);
}

function updateTrackProgress(nowTime: number): void {
  const now = performance.now();
  if (now - lastProgressUpdateAt < 180) return;
  lastProgressUpdateAt = now;
  const ratio =
    playback.duration > 0 && Number.isFinite(playback.duration)
      ? Math.min(1, Math.max(0, nowTime / playback.duration))
      : 0;
  progressFill.style.width = `${(ratio * 100).toFixed(1)}%`;
}

function renderLyricsFrame(): void {
  const title = (lyricsState.title || playback.title).trim();
  const artist = (lyricsState.artist || playback.artist).trim();
  const nowTime = effectiveTime();
  updateTrackProgress(nowTime);

  if (lyricsState.status === 'idle' && !title) {
    setLineText(currentLineText, 'MiguDesktop · 等待播放');
    setLineText(nextLine, '打开咪咕音乐播放任意歌曲即可同步歌词');
    setSweepPercent(100);
    lastRenderedActiveKey = 'idle';
    return;
  }

  if (lyricsState.status === 'empty') {
    const headline = `${title}${artist ? ` - ${artist}` : ''}`;
    triggerLineGlide(`empty:${headline}`);
    setLineText(currentLineText, headline);
    setLineText(nextLine, '纯音乐 · 暂无歌词');
    setSweepPercent(100);
    return;
  }

  if (lyricsState.status === 'loading') {
    const headline = `${title}${artist ? ` - ${artist}` : ''}`;
    triggerLineGlide(`loading:${headline}`);
    setLineText(currentLineText, headline);
    setLineText(nextLine, '正在同步歌词…');
    setSweepPercent(100);
    return;
  }

  if (lyricsState.status === 'ready' && lyricsState.lines.length > 0) {
    const lines = lyricsState.lines;
    const activeIndex = findActiveLyricIndex(lines, nowTime);
    if (activeIndex < 0) {
      const firstText = lines[0]?.text ?? '';
      triggerLineGlide(`pre:${lyricsState.trackKey}:${firstText}`);
      setLineText(currentLineText, firstText);
      setLineText(nextLine, lines[1]?.text ?? '');
      // Pre-intro: keep line subtly unplayed before first timestamp hits.
      setSweepPercent(0);
      return;
    }

    const active = lines[activeIndex]!;
    const upcoming = lines[activeIndex + 1];
    triggerLineGlide(`${lyricsState.trackKey}:${activeIndex}:${active.text}`);
    setLineText(currentLineText, active.text);
    setLineText(nextLine, upcoming?.text ?? '');

    const rawDuration = upcoming
      ? upcoming.time - active.time
      : playback.duration > active.time
        ? Math.min(8, playback.duration - active.time)
        : 4;
    const lineDuration = Math.min(14, Math.max(0.6, rawDuration));
    const sweep = ((nowTime - active.time) / lineDuration) * 100;
    setSweepPercent(sweep);
    return;
  }

  const fallback = title ? `${title}${artist ? ` - ${artist}` : ''}` : 'MiguDesktop · 等待播放';
  triggerLineGlide(`fallback:${fallback}`);
  setLineText(currentLineText, fallback);
  setLineText(nextLine, '');
  setSweepPercent(100);
}

function syncAnimationLoop(): void {
  const shouldAnimate =
    playback.isPlaying === true && lyricsState.status === 'ready';
  if (shouldAnimate && rafId === null) {
    const tick = (): void => {
      renderLyricsFrame();
      if (playback.isPlaying && lyricsState.status === 'ready') {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };
    rafId = window.requestAnimationFrame(tick);
  } else if (!shouldAnimate && rafId !== null) {
    window.cancelAnimationFrame(rafId);
    rafId = null;
  }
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
  if (!isTaskbar || settings.locked) {
    taskbarHovered = false;
    card.classList.remove('is-hovered');
    lastMouseThrough = null;
  } else {
    pushMouseThrough(!taskbarHovered);
  }
  renderLyricsFrame();
}

function applyPlayback(state: PlaybackState): void {
  playback = state;
  renderPlaybackControls();
  renderLyricsFrame();
  syncAnimationLoop();
}

prevBtn.addEventListener('click', () => runCommand('previous'));
playBtn.addEventListener('click', () => {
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
});
nextBtn.addEventListener('click', () => runCommand('next'));
fontDownBtn.addEventListener('click', () => runCommand('fontDown'));
fontUpBtn.addEventListener('click', () => runCommand('fontUp'));
modeBtn.addEventListener('click', () => runCommand('toggleMode'));
surfaceBtn.addEventListener('click', () => runCommand('toggleSurface'));
themeBtn.addEventListener('click', () => {
  currentTheme = currentTheme === 'light' ? 'dark' : 'light';
  saveTheme(currentTheme);
  applyTheme();
});
lockBtn.addEventListener('click', () => runCommand('lock'));
closeBtn.addEventListener('click', () => runCommand('close'));

// Pure JS pointer drag via Electron cursor screen coordinates. Avoids Windows 11
// DWM painting a ghost caption bar when dragging transparent frameless windows
// with `-webkit-app-region: drag`.
let activeDragPointerId: number | null = null;

card.addEventListener('pointerdown', (event: PointerEvent) => {
  if (event.button !== 0 || lyricsSettings.locked) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('.lyrics-toolbar, button')) return;
  activeDragPointerId = event.pointerId;
  card.classList.add('is-dragging');
  try {
    card.setPointerCapture(event.pointerId);
  } catch {
    // Ignore pointer capture failures if pointer already ended.
  }
  api.startDrag();
});

card.addEventListener('pointermove', (event: PointerEvent) => {
  if (activeDragPointerId === null || event.pointerId !== activeDragPointerId) {
    return;
  }
  api.dragMove();
});

function finishDrag(event?: PointerEvent): void {
  if (activeDragPointerId === null) {
    return;
  }
  if (event && event.pointerId !== activeDragPointerId) return;
  const pointerId = activeDragPointerId;
  activeDragPointerId = null;
  card.classList.remove('is-dragging');
  try {
    if (card.hasPointerCapture(pointerId)) {
      card.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore capture release errors.
  }
  api.endDrag();
  if (lyricsSettings.surface === 'taskbar' && !lyricsSettings.locked) {
    setTaskbarHovered(
      event
        ? isPointInsideTaskbarCard(event.clientX, event.clientY)
        : false,
    );
  }
}

card.addEventListener('pointerup', finishDrag);
card.addEventListener('pointercancel', finishDrag);
card.addEventListener('lostpointercapture', (event) => {
  if (activeDragPointerId === event.pointerId) finishDrag(event);
});
window.addEventListener('blur', () => {
  finishDrag();
});

function isPointInsideTaskbarCard(clientX: number, clientY: number): boolean {
  const rect = card.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  return (
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  );
}

// In taskbar mode, only the shrink-wrapped cover + lyrics content activates
// hover/toolbar and intercepts clicks; empty space to the right stays
// click-through so Windows tray icons underneath remain unaffected.
window.addEventListener('mousemove', (event: MouseEvent) => {
  if (lyricsSettings.surface !== 'taskbar' || lyricsSettings.locked) return;
  if (activeDragPointerId !== null) {
    setTaskbarHovered(true);
    return;
  }
  setTaskbarHovered(isPointInsideTaskbarCard(event.clientX, event.clientY));
});

document.addEventListener('mouseleave', () => {
  if (lyricsSettings.surface !== 'taskbar' || lyricsSettings.locked) return;
  if (activeDragPointerId !== null) return;
  setTaskbarHovered(false);
});

api.onLyricsState((state) => {
  lyricsState = state;
  renderPlaybackControls();
  renderLyricsFrame();
  syncAnimationLoop();
});
api.onPlaybackChanged((state) => {
  applyPlayback(state);
});
api.onSettingsChanged((settings) => {
  lyricsSettings = settings;
  applySettings();
});

applyTheme();

api
  .getSnapshot()
  .then((snapshot) => {
    lyricsState = snapshot.lyrics;
    playback = snapshot.playback;
    lyricsSettings = snapshot.settings;
    applySettings();
    renderPlaybackControls();
    renderLyricsFrame();
    syncAnimationLoop();
  })
  .catch((error: unknown) => {
    warn('Failed to load initial lyrics snapshot', error);
  });
