import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'src/specs',
  testMatch: '**/electron-smoke.spec.ts',
  timeout: 90_000,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'results/html', open: 'never' }]],
  outputDir: 'results/output',
});