// Gates the hardware-lab test suite behind TITAN_LAB so the standard
// pre-commit / affected test run does not fail outside the physical lab.
// Direct `npx jest` invocations are still hard-guarded by setup.ts.
import { execSync } from 'node:child_process';

if (process.env.TITAN_LAB === 'true') {
  execSync('jest --config jest.config.ts', { stdio: 'inherit' });
} else {
  console.log('hardware lab tests skipped (set TITAN_LAB=true to run)');
}