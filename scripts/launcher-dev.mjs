import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const electronVite = resolve(process.cwd(), 'node_modules/.bin/electron-vite.cmd');
const child = spawn(electronVite, ['dev'], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    // The launcher dev command is intentionally a local, auth-bypassed
    // workflow. Keep an explicitly supplied value respected for CI tooling.
    TITAN_DEV_MODE: process.env.TITAN_DEV_MODE ?? '1',
    // Required by Electron on this Windows workstation; production builds do
    // not use this wrapper and retain Chromium sandboxing.
    NO_SANDBOX: process.env.NO_SANDBOX ?? '1',
    ELECTRON_DISABLE_SECURITY_WARNINGS: 'true',
  },
  shell: true,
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
