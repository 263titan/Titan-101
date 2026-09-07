import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Resolve electron-vite the same way plotsync-dev does: via the JS entry run
// under process.execPath, avoiding the shell-wrapped .cmd shim. This keeps the
// spawn down to a single real process so the child Electron is reached directly.
const electronVite = [
  resolve(process.cwd(), 'node_modules/electron-vite/bin/electron-vite.js'),
  resolve(process.cwd(), '../../node_modules/electron-vite/bin/electron-vite.js'),
].find((p) => existsSync(p));

const env = {
  ...process.env,
  // The launcher dev command is intentionally a local, auth-bypassed
  // workflow. Keep an explicitly supplied value respected for CI tooling.
  TITAN_DEV_MODE: process.env.TITAN_DEV_MODE ?? '1',
  // Required by Electron on this Windows workstation; production builds do
  // not use this wrapper and retain Chromium sandboxing.
  NO_SANDBOX: process.env.NO_SANDBOX ?? '1',
  ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
};
// ELECTRON_RUN_AS_NODE is set system-wide on this workstation; it forces
// Electron to run as plain Node, making the `electron` module's `app` undefined
// and crashing the main process (TypeError: Cannot read properties of undefined
// (reading 'getPath')). Stripping it lets Electron boot as a real app window.
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(process.execPath, [electronVite, 'dev'], {
  cwd: process.cwd(),
  env,
  shell: false,
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});

child.on('error', (error) => {
  console.error('[Titan Launcher] Failed to start electron-vite:', error);
  process.exit(1);
});
