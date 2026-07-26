import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const repositoryRoot = resolve(import.meta.dirname, '..');
const typeScriptCli = resolve(repositoryRoot, 'node_modules', 'typescript', 'lib', 'tsc.js');
const workspaceRoots = ['apps', 'authorities', 'libs', 'sdk', 'services'];

if (!existsSync(typeScriptCli)) {
  throw new Error('TypeScript is not installed. Run pnpm install before typechecking.');
}

const configs = workspaceRoots.flatMap((workspaceRoot) => {
  const absoluteRoot = resolve(repositoryRoot, workspaceRoot);
  return readdirSync(absoluteRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => resolve(absoluteRoot, entry.name, 'tsconfig.json'))
    .filter(existsSync);
});

let failed = false;
for (const config of configs) {
  const result = spawnSync(process.execPath, [
    typeScriptCli,
    '--noEmit',
    '--pretty', 'false',
    '--rootDir', repositoryRoot,
    '--types', 'node,jest',
    '--project', config,
  ], {
    cwd: repositoryRoot,
    stdio: 'inherit',
  });
  failed ||= result.status !== 0;
}

process.exitCode = failed ? 1 : 0;
