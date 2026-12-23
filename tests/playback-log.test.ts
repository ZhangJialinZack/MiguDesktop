import { expect, it } from 'vitest';
import { playbackSample } from '../src/main/playback-log';

it('keeps buffering evidence but discards stream URLs and credentials', () => {
  const sample = playbackSample({ event: 'playing', waitMs: 770, bufferedSec: 1.234,
    position: 23, errorCode: 0, url: 'secret', title: 'private' });
  expect(sample).toMatchObject({ waitMs: 770, bufferedSec: 1.23, position: 23 });
  expect(JSON.stringify(sample)).not.toMatch(/secret|private/);
});

it('rejects unexpected events and malformed metrics', () => {
  expect(playbackSample({ event: 'unknown' })).toBeNull();
  expect(playbackSample({ event: 'waiting', readyState: 12, waitMs: -1 }))
    .toMatchObject({ readyState: null, waitMs: null });
});
