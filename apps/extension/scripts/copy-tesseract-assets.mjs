import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(extensionDir, '..', '..');
const outDir = path.join(extensionDir, 'public', 'tesseract');

const nodeModulesRoots = [
  path.join(extensionDir, 'node_modules'),
  path.join(repoRoot, 'node_modules'),
];

const hasAnyNodeModules = nodeModulesRoots.some((dir) => fs.existsSync(dir));
if (!hasAnyNodeModules) {
  console.log('[copy-tesseract] No node_modules directory found yet; skipping asset copy.');
  process.exit(0);
}

function findPackageDir(pkgName) {
  for (const root of nodeModulesRoots) {
    const candidate = path.join(root, ...pkgName.split('/'));
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function findFileRecursive(dir, targetName) {
  if (!dir || !fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === targetName) {
      return fullPath;
    }
    if (entry.isDirectory()) {
      const found = findFileRecursive(fullPath, targetName);
      if (found) return found;
    }
  }
  return null;
}

function copyFile(src, destName) {
  const dest = path.join(outDir, destName);
  fs.copyFileSync(src, dest);
  const size = fs.statSync(dest).size;
  console.log(`[copy-tesseract] Copied ${destName} (${size} bytes)`);
}

fs.mkdirSync(outDir, { recursive: true });

const tesseractPkg = findPackageDir('tesseract.js');
const tesseractCorePkg = findPackageDir('tesseract.js-core');
const engDataPkg = findPackageDir('@tesseract.js-data/eng');

const workerSrc = tesseractPkg ? path.join(tesseractPkg, 'dist', 'worker.min.js') : null;
const hasWorker = workerSrc && fs.existsSync(workerSrc);
const engDataSrc = findFileRecursive(engDataPkg, 'eng.traineddata.gz');

if (!hasWorker || !engDataSrc) {
  console.error('[copy-tesseract] Missing required Tesseract assets:');
  if (!hasWorker) {
    console.error(`  - worker.min.js not found (checked: ${workerSrc ?? 'tesseract.js package missing'})`);
  }
  if (!engDataSrc) {
    console.error(`  - eng.traineddata.gz not found inside @tesseract.js-data/eng (${engDataPkg ?? 'package missing'})`);
  }
  process.exit(1);
}

copyFile(workerSrc, 'worker.min.js');
copyFile(engDataSrc, 'eng.traineddata.gz');

const coreBaseNames = [
  'tesseract-core-simd-lstm',
  'tesseract-core-simd',
  'tesseract-core-lstm',
  'tesseract-core',
];

let copiedCoreCount = 0;
if (tesseractCorePkg) {
  for (const base of coreBaseNames) {
    for (const ext of ['.wasm.js', '.wasm']) {
      const fileName = `${base}${ext}`;
      const src = path.join(tesseractCorePkg, fileName);
      if (fs.existsSync(src)) {
        copyFile(src, fileName);
        copiedCoreCount += 1;
      }
    }
  }
}

if (copiedCoreCount === 0) {
  console.warn('[copy-tesseract] Warning: no tesseract.js-core wasm/js files found.');
} else {
  console.log(`[copy-tesseract] Done. Copied ${copiedCoreCount} core file(s) plus worker and eng.traineddata.gz.`);
}
