import { test, expect, _electron as electron } from '@playwright/test';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const repoRoot = path.resolve(__dirname, '../../../../');

const APPS = [
  { name: 'titan-printsync', title: 'Titan PrintSync', entry: 'out/main/index.js' },
  { name: 'titan-plotsync', title: 'Titan PlotSync', entry: 'out/main/index.js' },
];

test.describe('Electron smoke', () => {
  for (const app of APPS) {
    test(`${app.name} boots to a renderer window`, async () => {
      const appDir = path.join(repoRoot, 'apps', app.name);
      const entry = path.join(appDir, app.entry);
      if (!existsSync(entry)) {
        throw new Error(`Expected built entry ${entry}; run "pnpm --filter @titan/${app.name} build" first.`);
      }

      const appRequire = createRequire(path.join(appDir, 'package.json'));
      const executablePath = appRequire('electron') as string;

      const childEnv = { ...process.env };
      delete childEnv.ELECTRON_RUN_AS_NODE;

      const electronApp = await electron.launch({
        executablePath,
        args: [entry, '--no-sandbox'],
        env: childEnv,
      });

      try {
        const window = await electronApp.firstWindow();
        await window.waitForLoadState('domcontentloaded');
        await expect
          .poll(() => window.title(), { timeout: 15_000, message: `${app.name} window title` })
          .toContain(app.title);
      } finally {
        await electronApp.close();
      }
    });
  }
});