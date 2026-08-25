/**
 * Track D — Native Addon Assembler & Integrity Verifier
 *
 * Verifies and places platform-specific Rust .node artifacts into their correct
 * distribution locations prior to Electron bundling. Runs inside the CI packaging
 * job after all cross-compilation artifacts have been downloaded.
 *
 * Usage:
 *   npx tsx scripts/assemble-native-addons.ts [artifactsDir]
 *
 * Default artifactsDir: <cwd>/artifacts/native
 */
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

// ── Types ───────────────────────────────────────────────────────────────────

interface AddonMapping {
  /** Rust crate name (snake_case, used as .node filename prefix) */
  crateName: string;
  /** Workspace-relative path to the engine package */
  targetPath: string;
  /** Whether this addon is required — assembler fails if required addon is absent */
  required: boolean;
}

interface AssemblyResult {
  addon: string;
  platform: string;
  status: 'copied' | 'missing' | 'skipped';
  destination?: string;
  sha256?: string;
}

// ── Addon Registry ──────────────────────────────────────────────────────────

const ADDON_MAPPINGS: AddonMapping[] = [
  { crateName: 'motion_hal',          targetPath: 'engines/motion-hal',       required: true  },
  { crateName: 'plotvision_engine',   targetPath: 'engines/plotvision-engine', required: true  },
  { crateName: 'simulation_core',     targetPath: 'engines/simulation-core',   required: true  },
  { crateName: 'ai_engine',           targetPath: 'engines/ai-engine',         required: true  },
  { crateName: 'nest_engine',         targetPath: 'engines/nest-engine',        required: true  },
  { crateName: 'telemetry_engine',    targetPath: 'engines/telemetry-engine',  required: false },
];

const SUPPORTED_PLATFORMS = ['win32-x64', 'darwin-x64', 'darwin-arm64'] as const;
type Platform = (typeof SUPPORTED_PLATFORMS)[number];

// ── Utilities ───────────────────────────────────────────────────────────────

function sha256ofFile(filePath: string): string {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function log(icon: string, msg: string): void {
  process.stdout.write(`  ${icon}  ${msg}\n`);
}

// ── Core Assembler ──────────────────────────────────────────────────────────

export async function assembleNativeAddons(
  artifactsDir: string,
  cwd = process.cwd(),
): Promise<AssemblyResult[]> {
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║        Titan Track D — Native Addon Assembler        ║');
  console.log('╚══════════════════════════════════════════════════════╝\n');
  console.log(`  Artifacts dir : ${artifactsDir}`);
  console.log(`  Workspace root: ${cwd}\n`);

  if (!fs.existsSync(artifactsDir)) {
    throw new Error(`Artifacts directory does not exist: ${artifactsDir}`);
  }

  const results: AssemblyResult[] = [];
  let missingRequired = 0;

  for (const mapping of ADDON_MAPPINGS) {
    for (const platform of SUPPORTED_PLATFORMS) {
      const sourceFile = path.join(
        artifactsDir,
        `native-bindings-${platform}`,
        `${mapping.crateName}.${platform}.node`,
      );

      const destinationDir  = path.join(cwd, mapping.targetPath, 'build');
      const destinationFile = path.join(destinationDir, `${mapping.crateName}.${platform}.node`);

      if (!fs.existsSync(sourceFile)) {
        const status = mapping.required ? 'missing' : 'skipped';
        if (mapping.required) {
          log('❌', `MISSING (required): ${mapping.crateName} [${platform}]`);
          missingRequired++;
        } else {
          log('⚠️ ', `Skipped (optional): ${mapping.crateName} [${platform}]`);
        }
        results.push({ addon: mapping.crateName, platform, status });
        continue;
      }

      fs.mkdirSync(destinationDir, { recursive: true });
      fs.copyFileSync(sourceFile, destinationFile);

      const hash = sha256ofFile(destinationFile);
      log('✅', `${mapping.crateName} [${platform}] → ${destinationFile}`);
      log('  ', `   SHA-256: ${hash}`);

      results.push({
        addon: mapping.crateName,
        platform,
        status: 'copied',
        destination: destinationFile,
        sha256: hash,
      });
    }
  }

  // ── Manifest ─────────────────────────────────────────────────────────────

  const manifestPath = path.join(cwd, 'dist', 'native-addon-manifest.json');
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        platforms: SUPPORTED_PLATFORMS,
        addons: results,
      },
      null,
      2,
    ),
  );
  console.log(`\n  📋 Manifest written → ${manifestPath}`);

  // ── Fail Gate ─────────────────────────────────────────────────────────────

  if (missingRequired > 0) {
    console.error(`\n  🚨 Assembly FAILED: ${missingRequired} required addon(s) missing.\n`);
    process.exit(1);
  }

  const copied = results.filter(r => r.status === 'copied').length;
  console.log(`\n  ✅ Assembly complete — ${copied} addon(s) placed successfully.\n`);
  return results;
}

// ── CLI Entrypoint ───────────────────────────────────────────────────────────

if (require.main === module) {
  const artifactsPath = process.argv[2] ?? path.join(process.cwd(), 'artifacts/native');
  assembleNativeAddons(artifactsPath).catch((err: unknown) => {
    console.error('[Track D] Assembly failed:', err);
    process.exit(1);
  });
}
