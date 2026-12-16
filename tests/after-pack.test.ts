import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

type AfterPack = (context: {
  electronPlatformName: string;
  arch: number | string;
  appOutDir: string;
}) => Promise<void>;

const require = createRequire(import.meta.url);
const afterPack = require('../scripts/after-pack.cjs') as AfterPack;

describe('afterPack koffi unpack verification', () => {
  it('does nothing for non-Windows or non-x64 targets', async () => {
    await expect(
      afterPack({
        electronPlatformName: 'linux',
        arch: 1,
        appOutDir: path.join(os.tmpdir(), 'does-not-matter'),
      }),
    ).resolves.toBeUndefined();
    await expect(
      afterPack({
        electronPlatformName: 'win32',
        arch: 3,
        appOutDir: path.join(os.tmpdir(), 'does-not-matter'),
      }),
    ).resolves.toBeUndefined();
  });

  it('throws when the Windows x64 koffi native binary is missing', async () => {
    const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'migu-afterpack-'));
    try {
      await expect(
        afterPack({
          electronPlatformName: 'win32',
          arch: 1,
          appOutDir,
        }),
      ).rejects.toThrow(/Missing Windows x64 koffi native binary/);
    } finally {
      fs.rmSync(appOutDir, { recursive: true, force: true });
    }
  });

  it('copies the koffi binary and library to the canonical unpacked location', async () => {
    const appOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'migu-afterpack-'));
    try {
      const sourceDir = path.join(
        appOutDir,
        'resources',
        'app.asar.unpacked',
        'node_modules',
        '@koromix',
        'koffi-win32-x64',
        'win32_x64',
      );
      fs.mkdirSync(sourceDir, { recursive: true });
      const binary = Buffer.from('fake-koffi-binary');
      const lib = Buffer.from('fake-koffi-lib');
      fs.writeFileSync(path.join(sourceDir, 'koffi.node'), binary);
      fs.writeFileSync(path.join(sourceDir, 'koffi.lib'), lib);

      await afterPack({
        electronPlatformName: 'win32',
        arch: 'x64',
        appOutDir,
      });

      const targetDir = path.join(
        appOutDir,
        'resources',
        'app.asar.unpacked',
        'node_modules',
        'koffi',
        'win32_x64',
      );
      expect(fs.readFileSync(path.join(targetDir, 'koffi.node'))).toEqual(
        binary,
      );
      expect(fs.readFileSync(path.join(targetDir, 'koffi.lib'))).toEqual(lib);
    } finally {
      fs.rmSync(appOutDir, { recursive: true, force: true });
    }
  });
});
