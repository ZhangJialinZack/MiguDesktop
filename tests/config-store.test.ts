import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ConfigStore,
  sanitizeSettings,
  writeFileAtomic,
} from '../src/main/config-store';
import {
  DEFAULT_ACCELERATORS,
  DEFAULT_LYRICS_ACCENT_COLOR,
  createDefaultSettings,
} from '../src/shared/defaults';

let tempDir = '';
let settingsPath = '';

function listTmpFiles(dir: string): string[] {
  return fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'));
}

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'migu-desktop-config-'));
  settingsPath = path.join(tempDir, 'settings.json');
});

afterEach(() => {
  if (tempDir) fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('ConfigStore', () => {
  it('creates settings.json with defaults on first load', () => {
    const store = new ConfigStore(settingsPath);
    const loaded = store.load();

    expect(fs.existsSync(settingsPath)).toBe(true);
    expect(loaded).toEqual(createDefaultSettings());
    expect(loaded.closeAction).toBe('minimize-to-tray');
    expect(loaded.bounds).toEqual({
      x: null,
      y: null,
      width: 1280,
      height: 800,
      isMaximized: false,
    });
    expect(loaded.shortcuts.enabled).toBe(true);
    expect(loaded.shortcuts.bindings).toEqual(DEFAULT_ACCELERATORS);
    expect(loaded.lyrics).toEqual({
      visible: false,
      locked: false,
      surface: 'floating',
      mode: 'double',
      fontSize: 28,
      accentColor: DEFAULT_LYRICS_ACCENT_COLOR,
      position: null,
      taskbarAlign: 'left',
      taskbarOffsetX: null,
    });
    expect(loaded.launchAtStartup).toBe(false);
    expect(loaded.audioQuality).toBe('PQ');
    expect(loaded.autoCheckUpdates).toBe(true);

    const onDisk = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as Record<
      string,
      unknown
    >;
    expect(onDisk.closeAction).toBe('minimize-to-tray');
  });

  it('persists updates atomically and reloads them through a new store', () => {
    const store = new ConfigStore(settingsPath);
    store.load();

    const updated = store.update((current) => ({
      ...current,
      closeAction: 'quit',
      bounds: { x: 120, y: 140, width: 1440, height: 900, isMaximized: true },
      miniPlayerPosition: { x: 800, y: 500 },
      shortcuts: {
        enabled: false,
        bindings: {
          ...current.shortcuts.bindings,
          playPause: 'Control+Shift+P',
          nextTrack: '',
        },
      },
      lyrics: {
        ...current.lyrics,
        visible: true,
        locked: true,
        surface: 'taskbar',
        mode: 'single',
        fontSize: 36,
        accentColor: '#38bdf8',
        position: { x: 420, y: 730 },
        taskbarAlign: 'right',
        taskbarOffsetX: 980,
      },
      launchAtStartup: true,
      audioQuality: 'SQ',
      autoCheckUpdates: false,
    }));

    expect(updated.closeAction).toBe('quit');
    expect(updated.bounds.isMaximized).toBe(true);
    expect(updated.audioQuality).toBe('SQ');
    expect(updated.shortcuts.bindings.nextTrack).toBe('');
    expect(listTmpFiles(tempDir)).toEqual([]);

    const reloaded = new ConfigStore(settingsPath).load();
    expect(reloaded).toEqual(updated);
    expect(reloaded.miniPlayerPosition).toEqual({ x: 800, y: 500 });
    expect(reloaded.audioQuality).toBe('SQ');
    expect(reloaded.shortcuts.bindings.playPause).toBe('Control+Shift+P');
    expect(reloaded.shortcuts.bindings.nextTrack).toBe('');
    expect(reloaded.lyrics).toEqual({
      visible: true,
      locked: true,
      surface: 'taskbar',
      mode: 'single',
      fontSize: 36,
      accentColor: '#38BDF8',
      position: { x: 420, y: 730 },
      taskbarAlign: 'right',
      taskbarOffsetX: 980,
    });
    expect(reloaded.shortcuts.bindings.previousTrack).toBe(
      DEFAULT_ACCELERATORS.previousTrack,
    );
    expect(listTmpFiles(tempDir)).toEqual([]);
  });

  it('merges partial/legacy JSON with defaults and drops unknown fields', () => {
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({
        closeAction: 'quit',
        bounds: { width: 100, height: 50, x: 12 },
        shortcuts: {
          bindings: { playPause: '  Ctrl+Shift+P  ', nextTrack: '' },
        },
        miniPlayerPosition: { x: 'bad', y: 20 },
        lyrics: {
          visible: 'yes',
          locked: 1,
          mode: 'triple',
          fontSize: 999,
          accentColor: 'red',
          position: { x: 'bad', y: 12 },
        },
        launchAtStartup: 'yes',
        unknownField: 'ignored',
      }),
      'utf8',
    );

    const loaded = new ConfigStore(settingsPath).load();
    expect(loaded.closeAction).toBe('quit');
    expect(loaded.bounds).toEqual({
      x: 12,
      y: null,
      width: 900,
      height: 600,
      isMaximized: false,
    });
    expect(loaded.shortcuts.enabled).toBe(true);
    expect(loaded.shortcuts.bindings.playPause).toBe('Ctrl+Shift+P');
    expect(loaded.shortcuts.bindings.nextTrack).toBe('');
    expect(loaded.shortcuts.bindings.toggleMiniPlayer).toBe(
      DEFAULT_ACCELERATORS.toggleMiniPlayer,
    );
    expect(loaded.miniPlayerPosition).toBeNull();
    expect(loaded.lyrics).toEqual({
      visible: false,
      locked: false,
      surface: 'floating',
      mode: 'double',
      fontSize: 44,
      accentColor: DEFAULT_LYRICS_ACCENT_COLOR,
      position: null,
      taskbarAlign: 'left',
      taskbarOffsetX: null,
    });
    expect(loaded.launchAtStartup).toBe(false);
    expect(loaded.audioQuality).toBe('PQ');
    expect(loaded.autoCheckUpdates).toBe(true);
    expect('unknownField' in loaded).toBe(false);
  });

  it('recovers from corrupt or non-object JSON by rewriting defaults', () => {
    fs.writeFileSync(settingsPath, '{ definitely not json', 'utf8');
    const fromCorrupt = new ConfigStore(settingsPath).load();
    expect(fromCorrupt).toEqual(createDefaultSettings());
    expect(() => JSON.parse(fs.readFileSync(settingsPath, 'utf8'))).not.toThrow();

    fs.writeFileSync(settingsPath, '["unexpected"]', 'utf8');
    const fromArray = new ConfigStore(settingsPath).load();
    expect(fromArray).toEqual(createDefaultSettings());
    const rewritten = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as {
      closeAction: string;
    };
    expect(rewritten.closeAction).toBe('minimize-to-tray');
  });

  it('returns defensive copies so callers cannot mutate the cache', () => {
    const store = new ConfigStore(settingsPath);
    const loaded = store.load();
    loaded.closeAction = 'quit';
    loaded.shortcuts.bindings.playPause = 'Control+Shift+Z';
    loaded.bounds.width = 999;
    loaded.lyrics.fontSize = 99;
    loaded.lyrics.accentColor = '#000000';

    const fresh = store.get();
    expect(fresh.closeAction).toBe('minimize-to-tray');
    expect(fresh.shortcuts.bindings.playPause).toBe(
      DEFAULT_ACCELERATORS.playPause,
    );
    expect(fresh.bounds.width).toBe(1280);
    expect(fresh.lyrics.fontSize).toBe(28);
    expect(fresh.lyrics.accentColor).toBe(DEFAULT_LYRICS_ACCENT_COLOR);
  });

  it('sanitizes invalid values and bounds in direct calls', () => {
    const sanitized = sanitizeSettings({
      closeAction: 'explode',
      bounds: { width: 99999, height: -10, x: Number.NaN, y: 5, isMaximized: 1 },
      shortcuts: { enabled: 'no', bindings: { playPause: 123 } },
      autoCheckUpdates: false,
    });
    expect(sanitized.closeAction).toBe('minimize-to-tray');
    expect(sanitized.bounds.width).toBe(3840);
    expect(sanitized.bounds.height).toBe(600);
    expect(sanitized.bounds.x).toBeNull();
    expect(sanitized.bounds.y).toBe(5);
    expect(sanitized.bounds.isMaximized).toBe(false);
    expect(sanitized.shortcuts.enabled).toBe(true);
    expect(sanitized.shortcuts.bindings.playPause).toBe(
      DEFAULT_ACCELERATORS.playPause,
    );
    expect(sanitized.autoCheckUpdates).toBe(false);
  });

  it('migrates legacy settings without audioQuality and rejects invalid tiers', () => {
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({ closeAction: 'quit' }),
      'utf8',
    );
    expect(new ConfigStore(settingsPath).load().audioQuality).toBe('PQ');
    expect(sanitizeSettings({ audioQuality: 'ZQ' }).audioQuality).toBe('PQ');
    expect(sanitizeSettings({ audioQuality: 123 }).audioQuality).toBe('PQ');
    for (const quality of ['PQ', 'HQ', 'SQ', 'ZQ24'] as const) {
      expect(sanitizeSettings({ audioQuality: quality }).audioQuality).toBe(
        quality,
      );
    }
  });

  it('sanitizes and clamps valid lyrics settings', () => {
    const sanitized = sanitizeSettings({
      lyrics: {
        visible: true,
        locked: true,
        surface: 'taskbar',
        mode: 'single',
        fontSize: 12,
        accentColor: '#38bdf8',
        position: { x: 100.6, y: 200.2 },
        taskbarAlign: 'right',
        taskbarOffsetX: 640.4,
      },
    });
    expect(sanitized.lyrics).toEqual({
      visible: true,
      locked: true,
      surface: 'taskbar',
      mode: 'single',
      fontSize: 20,
      accentColor: '#38BDF8',
      position: { x: 101, y: 200 },
      taskbarAlign: 'right',
      taskbarOffsetX: 640,
    });
    expect(
      sanitizeSettings({
        lyrics: { fontSize: 44, accentColor: '#fbbf24' },
      }).lyrics.fontSize,
    ).toBe(44);
    expect(
      sanitizeSettings({
        lyrics: { fontSize: 44, accentColor: '#fbbf24' },
      }).lyrics.accentColor,
    ).toBe('#FBBF24');
  });
});

describe('writeFileAtomic', () => {
  it('creates parent directories and overwrites existing files without temp residue', () => {
    const nested = path.join(tempDir, 'nested', 'deep', 'settings.json');
    writeFileAtomic(nested, '{"value":1}\n');
    writeFileAtomic(nested, '{"value":2}\n');
    writeFileAtomic(nested, '{"value":3}\n');

    expect(fs.readFileSync(nested, 'utf8')).toBe('{"value":3}\n');
    expect(listTmpFiles(path.dirname(nested))).toEqual([]);
  });
});

it('migrates old theme settings and preserves explicit appearance choices', () => {
  expect(sanitizeSettings({}).theme).toBe('system');
  expect(sanitizeSettings({ theme: 'unexpected' }).theme).toBe('system');
  for (const theme of ['dark', 'light', 'system']) {
    expect(sanitizeSettings({ theme }).theme).toBe(theme);
  }
});
