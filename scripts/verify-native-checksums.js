/**
 * Track D — Native Addon Checksum Verifier
 *
 * Called in CI immediately after napi-rs compilation on each native OS runner.
 * Scans the compiled .node files and writes a platform-scoped SHA-256 manifest
 * that the packaging job can validate against before bundling.
 *
 * Usage: node scripts/verify-native-checksums.js <platform>
 *   e.g: node scripts/verify-native-checksums.js win32-x64
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const platform = process.argv[2];
if (!platform) {
  console.error('Usage: node verify-native-checksums.js <platform>');
  process.exit(1);
}

const SEARCH_ROOTS = [
  path.join(process.cwd(), 'engines'),
  path.join(process.cwd(), 'crates'),
];

/**
 * Recursively find all .node files under the given directories.
 */
function findNodeFiles(roots) {
  const found = [];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith('.node')) {
          found.push(full);
        }
      }
    };
    walk(root);
  }
  return found;
}

const nodeFiles = findNodeFiles(SEARCH_ROOTS);

if (nodeFiles.length === 0) {
  console.warn(`[verify-checksums] No .node files found for platform ${platform}. This may be expected if napi-rs targets have not been configured yet.`);
  process.exit(0);
}

const manifest = {
  platform,
  generatedAt: new Date().toISOString(),
  files: [],
};

for (const file of nodeFiles) {
  const buf = fs.readFileSync(file);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  const rel = path.relative(process.cwd(), file);
  manifest.files.push({ path: rel, sha256: hash, sizeBytes: buf.length });
  console.log(`  ✅  ${rel} → ${hash}`);
}

const outDir = path.join(process.cwd(), 'dist', 'checksums');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, `${platform}.json`);
fs.writeFileSync(outPath, JSON.stringify(manifest, null, 2));

console.log(`\n[verify-checksums] Manifest written → ${outPath} (${manifest.files.length} files)`);
