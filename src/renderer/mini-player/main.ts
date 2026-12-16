import type { MiniPlayerApi } from '../../shared/ipc';
import type { PlaybackState } from '../../shared/types';

declare global {
  interface Window {
    miguMiniPlayer: MiniPlayerApi;
  }
}

const api = window.miguMiniPlayer;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing Mini Player element: #${id}`);
  return element as T;
}

const cover = byId<HTMLDivElement>('cover');
const coverImg = byId<HTMLImageElement>('cover-img');
const titleEl = byId<HTMLDivElement>('title');
const artistEl = byId<HTMLDivElement>('artist');
const playBtn = byId<HTMLButtonElement>('play-btn');
const playIcon = playBtn.querySelector<SVGElement>('.ico-play');
const pauseIcon = playBtn.querySelector<SVGElement>('.ico-pause');
const prevBtn = byId<HTMLButtonElement>('prev-btn');
const nextBtn = byId<HTMLButtonElement>('next-btn');
const restoreBtn = byId<HTMLButtonElement>('restore-btn');
const hideBtn = byId<HTMLButtonElement>('hide-btn');
const progress = byId<HTMLDivElement>('progress');
const progressFill = byId<HTMLDivElement>('progress-fill');

let currentState: PlaybackState = {
  title: '',
  artist: '',
  coverUrl: '',
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  canControl: false,
  updatedAt: 0,
};
let loadedCoverUrl = '';
let failedCoverUrl = '';

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function run(action: () => Promise<void>): void {
  void action().catch((error: unknown) => {
    console.warn('[MiguDesktop Mini Player] IPC action failed:', formatError(error));
  });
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

function renderProgress(currentTime: number, duration: number): void {
  const ratio =
    duration > 0 && Number.isFinite(duration)
      ? Math.min(1, Math.max(0, currentTime / duration))
      : 0;
  const percent = Math.round(ratio * 1000) / 10;
  progressFill.style.width = `${percent}%`;
  progress.setAttribute('aria-valuenow', String(percent));
  progress.title =
    duration > 0
      ? `${formatTime(currentTime)} / ${formatTime(duration)}`
      : '播放进度';
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '00:00';
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function render(state: PlaybackState): void {
  currentState = state;

  const hasTitle = state.title.trim().length > 0;
  titleEl.textContent = hasTitle ? state.title : 'MiguDesktop';
  artistEl.textContent = hasTitle
    ? state.artist.trim() || '未知歌手'
    : '等待播放';

  renderCover(hasTitle ? state.coverUrl : '');
  renderProgress(state.currentTime, state.duration);

  const playing = state.isPlaying === true;
  playBtn.dataset.playing = playing ? 'true' : 'false';
  playIcon?.toggleAttribute('hidden', playing);
  pauseIcon?.toggleAttribute('hidden', !playing);
  const playLabel = playing ? '暂停' : '播放';
  playBtn.title = playLabel;
  playBtn.setAttribute('aria-label', playLabel);

  const controllable = state.canControl === true;
  playBtn.disabled = !controllable;
  prevBtn.disabled = !controllable;
  nextBtn.disabled = !controllable;
}

playBtn.addEventListener('click', () => {
  render({ ...currentState, isPlaying: !currentState.isPlaying });
  run(() => api.playPause());
});

prevBtn.addEventListener('click', () => {
  run(() => api.previous());
});

nextBtn.addEventListener('click', () => {
  run(() => api.next());
});

restoreBtn.addEventListener('click', () => {
  run(() => api.restoreMain());
});

hideBtn.addEventListener('click', () => {
  run(() => api.hideToTray());
});

function seekFromClientX(clientX: number): void {
  if (!currentState.canControl || currentState.duration <= 0) return;
  const rect = progress.getBoundingClientRect();
  if (rect.width <= 0) return;
  const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  const target = ratio * currentState.duration;
  render({
    ...currentState,
    currentTime: target,
  });
  run(() => api.seek(target));
}

progress.addEventListener('click', (event: MouseEvent) => {
  seekFromClientX(event.clientX);
});

progress.addEventListener('keydown', (event: KeyboardEvent) => {
  if (!currentState.canControl || currentState.duration <= 0) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    const delta = event.key === 'ArrowLeft' ? -5 : 5;
    const target = Math.min(
      currentState.duration,
      Math.max(0, currentState.currentTime + delta),
    );
    render({ ...currentState, currentTime: target });
    run(() => api.seek(target));
  } else if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault();
    const target = event.key === 'Home' ? 0 : currentState.duration;
    render({ ...currentState, currentTime: target });
    run(() => api.seek(target));
  }
});

window.addEventListener('keydown', (event: KeyboardEvent) => {
  if (event.code === 'Space' && event.target === document.body && !playBtn.disabled) {
    event.preventDefault();
    playBtn.click();
  }
});

api.onPlaybackChanged((state) => {
  render(state);
});

api
  .getPlayback()
  .then((state) => render(state))
  .catch((error: unknown) => {
    console.warn(
      '[MiguDesktop Mini Player] Failed to load playback state:',
      formatError(error),
    );
  });
