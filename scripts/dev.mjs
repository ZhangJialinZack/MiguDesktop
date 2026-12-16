#!/usr/bin/env node
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function main() {
  // Strip Electron's "run as Node" switch so developer shells that export it
  // (for example IDE/harness environments) still launch a real Electron app.
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;

  const build = spawnSync(
    process.execPath,
    [path.join(ROOT, 'scripts', 'build.mjs')],
    { cwd: ROOT, env, stdio: 'inherit' },
  );
  if (build.error) throw build.error;
  if (build.status !== 0) {
    process.exit(build.status ?? 1);
  }

  const electronPath = require('electron');
  if (typeof electronPath !== 'string' || !electronPath) {
    throw new Error('Unable to resolve the Electron executable path.');
  }

  const forwarded = process.argv.slice(2);
  // `pnpm dev -- --flag` may forward the separator itself; drop it so Electron
  // receives the flags as Chromium/Electron switches.
  if (forwarded[0] === '--') forwarded.shift();
  const args = ['.', ...forwarded];
  const child = spawn(electronPath, args, {
    cwd: ROOT,
    env,
    stdio: 'inherit',
  });

  child.on('error', (error) => {
    console.error(`[MiguDesktop] Failed to launch Electron: ${error.message}`);
    process.exit(1);
  });
  child.on('exit', (code, signal) => {
    if (signal) {
      console.error(`[MiguDesktop] Electron exited with signal ${signal}`);
      process.exit(1);
    }
    process.exit(code ?? 0);
  });
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
