#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const ASSETS = path.join(ROOT, 'assets');

const REQUIRED_ASSETS = [
  'icon.ico',
  'icon.png',
  'tray-icon.ico',
  'tray-icon.png',
  'thumbar-prev.png',
  'thumbar-play.png',
  'thumbar-pause.png',
  'thumbar-next.png',
];

function ensureAssets() {
  const missing = REQUIRED_ASSETS.filter((file) => !fs.existsSync(path.join(ASSETS, file)));
  if (missing.length > 0) {
    throw new Error(
      `Missing generated assets (${missing.join(', ')}). Run "pnpm run generate:icons" first.`,
    );
  }
}

function copyStatic(relativePath) {
  const from = path.join(SRC, 'renderer', relativePath);
  const to = path.join(DIST, 'renderer', relativePath);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

async function main() {
  ensureAssets();
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  // Main process.
  await build({
    entryPoints: [path.join(SRC, 'main', 'index.ts')],
    outfile: path.join(DIST, 'main', 'index.js'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron', 'electron-updater', 'koffi'],
    sourcemap: false,
    minify: false,
    logLevel: 'warning',
  });

  // Preload scripts (bundled independently, run in isolated/sandboxed contexts).
  await build({
    entryPoints: {
      'migu-bridge': path.join(SRC, 'preload', 'migu-bridge.ts'),
      'mini-player-preload': path.join(SRC, 'preload', 'mini-player-preload.ts'),
      'settings-preload': path.join(SRC, 'preload', 'settings-preload.ts'),
      'lyrics-preload': path.join(SRC, 'preload', 'lyrics-preload.ts'),
    },
    outdir: path.join(DIST, 'preload'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['electron'],
    sourcemap: false,
    minify: false,
    logLevel: 'warning',
  });

  // Renderer scripts (browser IIFEs).
  await build({
    entryPoints: {
      'mini-player/main': path.join(SRC, 'renderer', 'mini-player', 'main.ts'),
      'settings/main': path.join(SRC, 'renderer', 'settings', 'main.ts'),
      'lyrics/main': path.join(SRC, 'renderer', 'lyrics', 'main.ts'),
    },
    outdir: path.join(DIST, 'renderer'),
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: ['chrome120'],
    sourcemap: false,
    minify: false,
    logLevel: 'warning',
  });

  // Static renderer files.
  for (const file of [
    'mini-player/index.html',
    'mini-player/styles.css',
    'settings/index.html',
    'settings/styles.css',
    'lyrics/index.html',
    'lyrics/styles.css',
  ]) {
    copyStatic(file);
  }

  // Runtime icons and taskbar glyphs.
  fs.cpSync(ASSETS, path.join(DIST, 'assets'), { recursive: true });

  console.log('Built MiguDesktop into dist/:');
  console.log('  dist/main/index.js');
  console.log('  dist/preload/{migu-bridge,mini-player-preload,settings-preload,lyrics-preload}.js');
  console.log('  dist/renderer/{mini-player,settings,lyrics}/{index.html,styles.css,main.js}');
  console.log('  dist/assets/*');
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
