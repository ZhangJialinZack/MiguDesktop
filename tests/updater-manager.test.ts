import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const autoUpdater = {
    autoDownload: false,
    autoInstallOnAppQuit: true,
    allowPrerelease: false,
    allowDowngrade: false,
    logger: null as unknown,
    on: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
      handlers.set(event, callback);
    }),
    checkForUpdates: vi.fn(),
    downloadUpdate: vi.fn(),
    quitAndInstall: vi.fn(),
  };
  return { autoUpdater, handlers };
});

vi.mock('electron-updater', () => ({ autoUpdater: mocks.autoUpdater }));

import { UpdaterManager } from '../src/main/updater-manager';

function createManager(): {
  manager: UpdaterManager;
  onStateChanged: ReturnType<typeof vi.fn>;
} {
  const onStateChanged = vi.fn();
  const manager = new UpdaterManager({
    currentVersion: '1.0.0',
    isPackaged: true,
    onStateChanged,
    openExternal: vi.fn(async () => undefined),
    onBeforeInstall: vi.fn(),
  });
  return { manager, onStateChanged };
}

describe('UpdaterManager', () => {
  beforeEach(({ onTestFinished }) => {
    vi.stubGlobal('process', Object.create(process, { platform: { value: 'win32' } }));
    onTestFinished(() => { vi.unstubAllGlobals(); });
    mocks.handlers.clear();
    mocks.autoUpdater.on.mockClear();
    mocks.autoUpdater.checkForUpdates.mockReset();
    mocks.autoUpdater.downloadUpdate.mockReset();
    mocks.autoUpdater.quitAndInstall.mockReset();
  });

  it('does not query the Windows release feed on macOS', async () => {
    vi.stubGlobal('process', Object.create(process, { platform: { value: 'darwin' } }));
    const { manager } = createManager();
    expect((await manager.check()).errorMessage).toContain('macOS');
    expect(mocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();
  });

  it('returns the current downloading state from check() without starting another check', async () => {
    let resolveDownload!: () => void;
    const downloadGate = new Promise<void>((resolve) => {
      resolveDownload = resolve;
    });
    mocks.autoUpdater.downloadUpdate.mockImplementation(() => downloadGate);
    mocks.autoUpdater.checkForUpdates.mockResolvedValue({
      updateInfo: { version: '1.0.0', releaseNotes: '' },
    });

    const { manager } = createManager();
    const updateAvailable = mocks.handlers.get('update-available');
    expect(updateAvailable).toBeTypeOf('function');
    updateAvailable!({ version: '1.0.1', releaseNotes: 'Bug fixes' });
    expect(manager.getState().status).toBe('available');

    const downloadPromise = manager.download();
    expect(manager.getState().status).toBe('downloading');

    const checkState = await manager.check();
    expect(checkState.status).toBe('downloading');
    expect(checkState.latestVersion).toBe('1.0.1');
    expect(mocks.autoUpdater.checkForUpdates).not.toHaveBeenCalled();

    resolveDownload();
    await downloadPromise;
    expect(manager.getState().status).toBe('downloaded');
  });

  it('still runs a normal check after a download has finished', async () => {
    let resolveDownload!: () => void;
    const downloadGate = new Promise<void>((resolve) => {
      resolveDownload = resolve;
    });
    mocks.autoUpdater.downloadUpdate.mockImplementation(() => downloadGate);
    mocks.autoUpdater.checkForUpdates.mockResolvedValue({
      updateInfo: { version: '1.0.0', releaseNotes: '' },
    });

    const { manager } = createManager();
    mocks.handlers.get('update-available')?.({
      version: '1.0.1',
      releaseNotes: '',
    });
    const downloadPromise = manager.download();
    resolveDownload();
    await downloadPromise;

    mocks.handlers.get('update-available')?.({
      version: '1.0.2',
      releaseNotes: 'Next',
    });
    const state = await manager.check();
    expect(mocks.autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(state.status).toBe('not-available');
  });
});
