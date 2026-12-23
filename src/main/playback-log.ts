import { promises as fs } from 'node:fs';

const events = new Set(['waiting', 'stalled', 'playing', 'pause', 'error', 'seeking',
  'seeked', 'emptied', 'loadstart', 'sample', 'quality-change']);

export function playbackSample(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (typeof data.event !== 'string' || !events.has(data.event)) return null;
  const number = (value: unknown, max: number) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
      ? Math.round(value * 100) / 100 : null;
  return {
    event: data.event,
    actualQuality: typeof data.actualQuality === 'string' &&
      ['PQ', 'HQ', 'SQ', 'ZQ24'].includes(data.actualQuality) ? data.actualQuality : null,
    tickDelayMs: number(data.tickDelayMs, 86400000),
    position: number(data.position, 86400),
    bufferedSec: number(data.bufferedSec, 86400),
    readyState: number(data.readyState, 4),
    networkState: number(data.networkState, 3),
    errorCode: number(data.errorCode, 4),
    waitMs: number(data.waitMs, 86400000),
    seeking: data.seeking === true,
  };
}

// Never serialize raw renderer data, URLs, track metadata or credentials.
export function createPlaybackLog(file: string) {
  let pending = 0;
  let chain = Promise.resolve();
  return (raw: unknown, quality: string) => {
    const sample = playbackSample(raw);
    if (!sample || pending >= 24) return;
    const line = JSON.stringify({ time: new Date().toISOString(), preferredQuality: quality, ...sample });
    pending++;
    chain = chain.then(async () => {
      const size = (await fs.stat(file).catch(() => null))?.size ?? 0;
      if (size >= 512 * 1024) await fs.rename(file, file + '.1');
      await fs.appendFile(file, line + '\n', { mode: 0o600 });
    }).catch(() => console.warn('[MiguDesktop] Playback log unavailable'))
      .finally(() => { pending--; });
  };
}
