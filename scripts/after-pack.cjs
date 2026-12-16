const fs = require('node:fs');
const path = require('node:path');

/**
 * koffi 3.x ships its Windows x64 native addon in the optional
 * `@koromix/koffi-win32-x64` package. Mirror that single win32_x64 binary into
 * `node_modules/koffi/win32_x64` inside app.asar.unpacked so the unpacked
 * layout matches the expected canonical path while still loading through
 * koffi's own resolver.
 */
async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  if (context.arch !== 1 && context.arch !== 'x64') return;
  const resourcesDir = path.join(context.appOutDir, 'resources');
  const unpackedModules = path.join(
    resourcesDir,
    'app.asar.unpacked',
    'node_modules',
  );
  const sourceDir = path.join(
    unpackedModules,
    '@koromix',
    'koffi-win32-x64',
    'win32_x64',
  );
  const sourceBinary = path.join(sourceDir, 'koffi.node');
  if (!fs.existsSync(sourceBinary)) {
    throw new Error(
      `[afterPack] Missing Windows x64 koffi native binary: ${sourceBinary}. ` +
        'Ensure @koromix/koffi-win32-x64 is installed and unpacked.',
    );
  }
  const targetDir = path.join(unpackedModules, 'koffi', 'win32_x64');
  fs.mkdirSync(targetDir, { recursive: true });
  fs.copyFileSync(sourceBinary, path.join(targetDir, 'koffi.node'));
  const sourceLib = path.join(sourceDir, 'koffi.lib');
  if (fs.existsSync(sourceLib)) {
    fs.copyFileSync(sourceLib, path.join(targetDir, 'koffi.lib'));
  }
}

module.exports = afterPack;
module.exports.default = afterPack;
