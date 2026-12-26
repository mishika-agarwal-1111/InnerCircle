import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extensionDir, '..', '..');
const distDir = path.join(extensionDir, '.output', 'chrome-mv3');
const manifestPath = path.join(distDir, 'manifest.json');
const pkgJsonPath = path.join(extensionDir, 'package.json');
const releaseDir = path.join(repoRoot, 'release');

if (!fs.existsSync(manifestPath)) {
  console.error(`[package-extension] Missing build output at ${manifestPath}. Run "npm run build:extension" first.`);
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
const rawVersion = process.env.RELEASE_VERSION || pkg.version || '0.1.0';
const versionTag = rawVersion.startsWith('v') ? rawVersion : `v${rawVersion}`;

fs.mkdirSync(releaseDir, { recursive: true });
const zipName = `framenote-chrome-mv3-${versionTag}.zip`;
const zipPath = path.join(releaseDir, zipName);
const shaPath = `${zipPath}.sha256`;

if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
}

if (process.platform === 'win32') {
  const escapedSrc = path.join(distDir, '*').replace(/'/g, "''");
  const escapedDst = zipPath.replace(/'/g, "''");
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Compress-Archive -Path '${escapedSrc}' -DestinationPath '${escapedDst}' -Force`,
    ],
    { stdio: 'inherit' },
  );
} else {
  execFileSync('zip', ['-r', zipPath, '.'], { cwd: distDir, stdio: 'inherit' });
}

const zipBytes = fs.readFileSync(zipPath);
const sha256 = crypto.createHash('sha256').update(zipBytes).digest('hex');
fs.writeFileSync(shaPath, `${sha256}  ${zipName}\n`, 'utf8');

const sizeMb = (zipBytes.byteLength / (1024 * 1024)).toFixed(2);
console.log(`[package-extension] Created ${zipPath} (${sizeMb} MB)`);
console.log(`[package-extension] SHA-256: ${sha256}`);
