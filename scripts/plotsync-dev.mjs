import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
// Electron-vite appends ELECTRON_CLI_ARGS after the entry path, where Chromium
// treats them as application arguments. PlotSync reads this flag in the main
// process instead, so the switches are applied before Electron initializes.

const command = [
  resolve(process.cwd(), 'node_modules/electron-vite/bin/electron-vite.js'),
  resolve(process.cwd(), '../../node_modules/electron-vite/bin/electron-vite.js'),
].find((p) => existsSync(p));
const env = { ...process.env, TITAN_PLOTSYNC_SAFE_MODE: '1' };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(process.execPath, [command, 'dev'], {
  cwd: process.cwd(),
  env,
  shell: false,
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
