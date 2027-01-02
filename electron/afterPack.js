const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function findRcedit() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const cacheDir = path.join(localAppData, 'electron-builder', 'Cache', 'winCodeSign');
  if (!fs.existsSync(cacheDir)) return null;

  const entries = fs.readdirSync(cacheDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const candidate = path.join(cacheDir, entry.name, 'rcedit-x64.exe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const pkg = require(path.join(context.packager.projectDir, 'package.json'));
  const productName = pkg.build?.productName || pkg.productName || 'Mashal AI';
  const exePath = path.join(context.appOutDir, `${productName}.exe`);
  const iconPath = path.join(context.packager.projectDir, 'public', 'icon.ico');

  if (!fs.existsSync(exePath)) {
    throw new Error(`afterPack: executable not found at ${exePath}`);
  }
  if (!fs.existsSync(iconPath)) {
    throw new Error(`afterPack: icon not found at ${iconPath}`);
  }

  const rcedit = findRcedit();
  if (!rcedit) {
    throw new Error('afterPack: rcedit-x64.exe not found in electron-builder winCodeSign cache');
  }

  const rawVersion = pkg.version || '3.1.0';
  const version = rawVersion.split('-')[0].split('+')[0];
  const authorName = typeof pkg.author === 'string' ? pkg.author : (pkg.author?.name || 'Mashal Khan');
  const args = [
    exePath,
    '--set-icon', iconPath,
    '--set-version-string', 'ProductName', productName,
    '--set-version-string', 'FileDescription', pkg.description || productName,
    '--set-version-string', 'CompanyName', authorName,
    '--set-version-string', 'LegalCopyright', `Copyright (c) ${new Date().getFullYear()} ${authorName}`,
    '--set-version-string', 'OriginalFilename', `${productName}.exe`,
    '--set-version-string', 'InternalName', productName,
    '--set-file-version', version,
    '--set-product-version', version
  ];

  execFileSync(rcedit, args, { stdio: 'inherit' });
  console.log(`[afterPack] Stamped icon and v${version} metadata onto ${exePath}`);
};
