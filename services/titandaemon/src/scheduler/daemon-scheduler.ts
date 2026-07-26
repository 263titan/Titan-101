// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Task Scheduler
// Cron-based scheduler for periodic maintenance tasks.
// ─────────────────────────────────────────────────────────────────────────────
import cron, { type ScheduledTask as CronScheduledTask } from 'node-cron';
import { createLogger, now } from '@titan/common';

const log = createLogger('titandaemon:scheduler');

export interface ScheduledTask {
  name:       string;
  schedule:   string;  // cron expression
  handler:    () => Promise<void>;
  runOnStart?: boolean;
}

interface TaskEntry extends ScheduledTask {
  task:       CronScheduledTask | null;
  lastRan?:   string;
  lastError?: string;
  runCount:   number;
}

export class DaemonScheduler {
  private readonly tasks = new Map<string, TaskEntry>();

  register(task: ScheduledTask): void {
    this.tasks.set(task.name, { ...task, task: null, runCount: 0 });
    log.info('Task registered', { name: task.name, schedule: task.schedule });
  }

  startAll(): void {
    for (const entry of this.tasks.values()) {
      this._scheduleTask(entry);
      if (entry.runOnStart) {
        void this._runTask(entry);
      }
    }
    log.info('Scheduler started', { tasks: this.tasks.size });
  }

  stopAll(): void {
    for (const entry of this.tasks.values()) {
      entry.task?.stop();
    }
    log.info('Scheduler stopped');
  }

  async runNow(name: string): Promise<void> {
    const entry = this.tasks.get(name);
    if (!entry) throw new Error(`Task '${name}' not found`);
    await this._runTask(entry);
  }

  getStatus(): Record<string, { lastRan?: string; lastError?: string; runCount: number; schedule: string }> {
    const result: Record<string, { lastRan?: string; lastError?: string; runCount: number; schedule: string }> = {};
    for (const [name, entry] of this.tasks) {
      result[name] = {
        lastRan:   entry.lastRan,
        lastError: entry.lastError,
        runCount:  entry.runCount,
        schedule:  entry.schedule,
      };
    }
    return result;
  }

  private _scheduleTask(entry: TaskEntry): void {
    if (!cron.validate(entry.schedule)) {
      log.error(`Invalid cron expression for task '${entry.name}'`, undefined, { schedule: entry.schedule });
      return;
    }

    entry.task = cron.schedule(entry.schedule, async () => {
      await this._runTask(entry);
    }, { timezone: 'UTC' });
  }

  private async _runTask(entry: TaskEntry): Promise<void> {
    log.debug('Running scheduled task', { name: entry.name });
    const start = Date.now();
    try {
      await entry.handler();
      entry.lastRan    = now();
      entry.runCount++;
      entry.lastError  = undefined;
      log.info('Task completed', { name: entry.name, durationMs: Date.now() - start });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      entry.lastError = msg;
      log.error(`Task '${entry.name}' failed`, e instanceof Error ? e : new Error(msg));
    }
  }
}

// ── Default tasks for TitanDaemon ─────────────────────────────────────────────
export function buildDefaultTasks(): ScheduledTask[] {
  return [
    {
      name:     'stale-service-check',
      schedule: '*/30 * * * * *',  // every 30 seconds
      handler:  async () => {
        // Implemented in daemon main — staleServices check
      },
    },
    {
      name:     'log-retention',
      schedule: '0 2 * * *',        // 02:00 UTC daily
      handler:  async () => {
        log.info('Running log retention pass');
        // SyncTrace server handles its own retention — daemon triggers via IPC
      },
    },
    {
      name:     'heartbeat-emit',
      schedule: '*/10 * * * * *',   // every 10 seconds
      handler:  async () => {
        // Daemon emits health metrics to SyncTrace
        log.trace('Heartbeat');
      },
    },
    {
      name:       'nightly-backup',
      schedule:   '0 3 * * *',      // 03:00 UTC daily
      runOnStart: false,
      handler:    async () => {
        log.info('Nightly backup triggered (stub — CloudSync handles actual backup)');
      },
    },
  ];
}
