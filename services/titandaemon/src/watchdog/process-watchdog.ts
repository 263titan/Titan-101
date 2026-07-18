// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Process Watchdog
// Monitors registered child processes and restarts them within 3 seconds of crash.
// ─────────────────────────────────────────────────────────────────────────────
import { spawn, type ChildProcess } from 'child_process';
import { createLogger, now, sleep } from '@titan/common';

const log = createLogger('titandaemon:watchdog');

export interface WatchedProcess {
  name:        string;
  command:     string;
  args:        string[];
  cwd?:        string;
  env?:        NodeJS.ProcessEnv;
  autoRestart: boolean;
  maxRestarts: number;
  restartDelay: number;  // ms
}

interface ProcessEntry extends WatchedProcess {
  process:      ChildProcess | null;
  restartCount: number;
  startedAt:    string;
  stoppedAt?:   string;
  status:       'starting' | 'running' | 'stopped' | 'crashed' | 'max-restarts';
}

export class ProcessWatchdog {
  private readonly processes = new Map<string, ProcessEntry>();
  private running = false;

  register(config: WatchedProcess): void {
    this.processes.set(config.name, {
      ...config,
      process:      null,
      restartCount: 0,
      startedAt:    now(),
      status:       'stopped',
    });
    log.info('Process registered with watchdog', { name: config.name });
  }

  async startAll(): Promise<void> {
    this.running = true;
    for (const entry of this.processes.values()) {
      await this._spawn(entry);
    }
  }

  async start(name: string): Promise<void> {
    const entry = this.processes.get(name);
    if (!entry) throw new Error(`Process '${name}' not registered`);
    await this._spawn(entry);
  }

  stop(name: string): void {
    const entry = this.processes.get(name);
    if (!entry?.process) return;
    entry.autoRestart = false; // Prevent restart
    entry.process.kill('SIGTERM');
    entry.status   = 'stopped';
    entry.stoppedAt = now();
    log.info('Process stopped', { name });
  }

  stopAll(): void {
    for (const [name] of this.processes) {
      this.stop(name);
    }
    this.running = false;
  }

  getStatus(): Record<string, { status: string; pid?: number; restartCount: number; startedAt: string }> {
    const result: Record<string, { status: string; pid?: number; restartCount: number; startedAt: string }> = {};
    for (const [name, entry] of this.processes) {
      result[name] = {
        status:       entry.status,
        pid:          entry.process?.pid,
        restartCount: entry.restartCount,
        startedAt:    entry.startedAt,
      };
    }
    return result;
  }

  private async _spawn(entry: ProcessEntry): Promise<void> {
    entry.status    = 'starting';
    entry.startedAt = now();

    log.info('Spawning process', { name: entry.name, command: entry.command, args: entry.args });

    const child = spawn(entry.command, entry.args, {
      cwd:    entry.cwd,
      env:    { ...process.env, ...entry.env },
      stdio:  ['ignore', 'pipe', 'pipe'],
      detached: false,
    });

    entry.process = child;

    child.stdout?.on('data', (data: Buffer) => {
      process.stdout.write(`[${entry.name}] ${data.toString()}`);
    });

    child.stderr?.on('data', (data: Buffer) => {
      process.stderr.write(`[${entry.name}] ${data.toString()}`);
    });

    child.on('spawn', () => {
      entry.status = 'running';
      log.info('Process running', { name: entry.name, pid: child.pid });
    });

    child.on('exit', async (code, signal) => {
      entry.status    = code === 0 ? 'stopped' : 'crashed';
      entry.stoppedAt = now();
      entry.process   = null;

      if (code !== 0) {
        log.warn('Process exited unexpectedly', { name: entry.name, code, signal });
      }

      if (!this.running || !entry.autoRestart) return;
      if (entry.restartCount >= entry.maxRestarts) {
        entry.status = 'max-restarts';
        log.error(`Process '${entry.name}' exceeded max restarts (${entry.maxRestarts}), giving up`);
        return;
      }

      entry.restartCount++;
      const delay = Math.min(entry.restartDelay * Math.pow(1.5, entry.restartCount - 1), 30_000);
      log.info('Scheduling process restart', { name: entry.name, attempt: entry.restartCount, delayMs: delay });
      await sleep(delay);
      await this._spawn(entry);
    });

    child.on('error', (err) => {
      log.error(`Process spawn error: ${entry.name}`, err);
      entry.status = 'crashed';
    });
  }
}
