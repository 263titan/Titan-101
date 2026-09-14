// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Proactive Maintenance Scheduler
// Derives per-device maintenance slots from the RUL forecasts coming out of
// the device-health pipeline: a print-head service window is opened roughly
// 800h before predicted end-of-life, ink filters follow a fixed cadence, and
// every recommendation is persisted so the dashboard can schedule/confirm
// maintenance windows from the calendar.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import { createLogger } from '@titan/common';
import { DeviceHealthPipeline } from './device-health-pipeline.js';
import { MaintenanceStore, type StoredMaintenanceTask } from './maintenance-store.js';

const log = createLogger('titandaemon:maintenance');

export interface MaintenanceRecommendationEvent {
  deviceId: string;
  component: string;
  taskType: string;
  title: string;
  nextDueAt: number;
  status: string;
  recommendationType: 'due' | 'overdue' | 'scheduled';
  rulHours: number;
  createdAt: number;
}

const PRINT_HEAD_SERVICE_LEAD_HOURS = 800;
const FILTER_INTERVAL_HOURS = 2000;
const RECOMMEND_SCAN_INTERVAL_MS = 60 * 60 * 1000;

export interface MaintenanceSchedulerOptions {
  health: DeviceHealthPipeline;
  store?: MaintenanceStore;
  dbPath?: string;
  scanIntervalMs?: number;
}

export class MaintenanceScheduler extends EventEmitter {
  private readonly health: DeviceHealthPipeline;
  private readonly store: MaintenanceStore;
  private readonly scanIntervalMs: number;
  private timer: ReturnType<typeof setInterval> | undefined;
  private running = false;

  constructor(options: MaintenanceSchedulerOptions) {
    super();
    this.health = options.health;
    this.store = options.store ?? new MaintenanceStore(options.dbPath);
    if (!options.store && !options.dbPath) {
      throw new Error('MaintenanceScheduler requires a store or dbPath');
    }
    this.scanIntervalMs = options.scanIntervalMs ?? RECOMMEND_SCAN_INTERVAL_MS;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.timer = setInterval(() => this.evaluate(), this.scanIntervalMs);
    this.timer.unref?.();
    this.evaluate();
    log.info('MaintenanceScheduler started', { scanIntervalMs: this.scanIntervalMs });
  }

  stop(): void {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.store.close();
    log.info('MaintenanceScheduler stopped');
  }

  isRunning(): boolean {
    return this.running;
  }

  getTasks(deviceId?: string): StoredMaintenanceTask[] {
    return this.store.listTasks(deviceId);
  }

  getHistory(deviceId?: string, limit = 50) {
    return this.store.listHistory(deviceId, limit);
  }

  recordCompleted(
    task: { deviceId: string; component: string; taskType: string; title: string; intervalHours: number },
    note = '',
  ): { taskId: number; nextDueAt: number } {
    const result = this.store.recordCompletion(task, note);
    this.evaluate();
    return result;
  }

  /** Re-derive maintenance slots from the latest RUL forecasts. */
  evaluate(): void {
    if (!this.running) return;
    const nowMs = Date.now();
    const devices = this.health.getLatest();
    const already = new Set<string>();

    for (const deviceId of devices.keys()) {
      const forecast = this.health.getForecast(deviceId, 'Print Head');
      const rulHours = forecast?.rulHours ?? 0;
      already.add(deviceId);

      // Print-head service window: open PRINT_HEAD_SERVICE_LEAD_HOURS before EOL.
      if (rulHours > 0) {
        const leadHours = Math.max(24, rulHours - PRINT_HEAD_SERVICE_LEAD_HOURS);
        const intervalHours = Math.max(24, Math.round(rulHours / 2));
        this.store.upsertTask({
          deviceId,
          component: 'Print Head',
          taskType: 'print-head.service',
          title: 'Print-head service',
          intervalHours,
          nextDueAt: nowMs + leadHours * 3600000,
          lastCompletedAt: null,
        });
      }

      // Ink filter: fixed replacement cadence.
      this.store.upsertTask({
        deviceId,
        component: 'Ink System',
        taskType: 'ink.filter',
        title: 'Ink filter replacement',
        intervalHours: FILTER_INTERVAL_HOURS,
        nextDueAt: nowMs + FILTER_INTERVAL_HOURS * 3600000,
        lastCompletedAt: null,
      });
    }

    for (const task of this.store.listTasks()) {
      const overdue = task.nextDueAt < nowMs;
      const dueSoon = task.nextDueAt - nowMs <= RECOMMEND_SCAN_INTERVAL_MS * 4 + PRINT_HEAD_SERVICE_LEAD_HOURS * 3600000;
      if (!already.has(task.deviceId) || (!overdue && !dueSoon)) continue;
      const event: MaintenanceRecommendationEvent = {
        deviceId: task.deviceId,
        component: task.component,
        taskType: task.taskType,
        title: task.title,
        nextDueAt: task.nextDueAt,
        status: task.status,
        recommendationType: overdue ? 'overdue' : 'due',
        rulHours: 0,
        createdAt: nowMs,
      };
      this.emit('maintenance-recommendation', event);
    }
  }
}