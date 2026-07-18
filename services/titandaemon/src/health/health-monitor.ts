// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Health Monitor
// Centralized health tracking for all services, daemons, and system resources.
// Reports to SyncTrace and exposes health API.
// ─────────────────────────────────────────────────────────────────────────────
import { EventEmitter } from 'events';
import os from 'os';
import { createLogger, now, TITAN_VERSION } from '@titan/common';

const log = createLogger('titandaemon:health');

// ── Types ────────────────────────────────────────────────────────────────────
export interface ServiceHealth {
  name: string;
  status: 'healthy' | 'degraded' | 'unhealthy' | 'unknown';
  pid?: number;
  uptimeMs: number;
  memoryMB: number;
  cpuPercent: number;
  lastCheckAt: string;
  error?: string;
}

export interface SystemHealth {
  platform: string;
  arch: string;
  totalMemoryMB: number;
  usedMemoryMB: number;
  freeMemoryMB: number;
  memoryPercentUsed: number;
  cpuLoadAvg: number[];
  cpuCores: number;
  diskFreeGB: number;
  networkInterfaces: number;
  titanVersion: string;
  daemonUptimeMs: number;
  checkedAt: string;
}

export interface HealthReport {
  overall: 'healthy' | 'degraded' | 'unhealthy';
  services: ServiceHealth[];
  system: SystemHealth;
  alerts: HealthAlert[];
}

export interface HealthAlert {
  level: 'info' | 'warning' | 'critical';
  source: string;
  message: string;
  timestamp: string;
}

interface HealthConfig {
  checkIntervalMs: number;
  memoryWarningPercent: number;
  memoryCriticalPercent: number;
  cpuWarningPercent: number;
  cpuCriticalPercent: number;
  diskWarningGB: number;
  alertHistorySize: number;
}

const DEFAULT_CONFIG: HealthConfig = {
  checkIntervalMs: 10_000,
  memoryWarningPercent: 75,
  memoryCriticalPercent: 90,
  cpuWarningPercent: 80,
  cpuCriticalPercent: 95,
  diskWarningGB: 10,
  alertHistorySize: 100,
};

// ── Health Monitor ───────────────────────────────────────────────────────────
export class HealthMonitor extends EventEmitter {
  private readonly config: HealthConfig;
  private readonly services = new Map<string, ServiceHealth>();
  private readonly alerts: HealthAlert[] = [];
  private checkTimer: ReturnType<typeof setInterval> | null = null;
  private startedAt: string;
  private running = false;

  constructor(config: Partial<HealthConfig> = {}) {
    super();
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.startedAt = now();
  }

  start(): void {
    this.running = true;
    this.checkTimer = setInterval(() => {
      void this._performCheck();
    }, this.config.checkIntervalMs);

    // Initial check
    void this._performCheck();
    log.info('Health Monitor started', { intervalMs: this.config.checkIntervalMs });
  }

  stop(): void {
    this.running = false;
    if (this.checkTimer) clearInterval(this.checkTimer);
    log.info('Health Monitor stopped');
  }

  // ── Service registration ──────────────────────────────────────────────────
  registerService(name: string): void {
    this.services.set(name, {
      name,
      status: 'unknown',
      uptimeMs: 0,
      memoryMB: 0,
      cpuPercent: 0,
      lastCheckAt: now(),
    });
  }

  updateServiceHealth(name: string, health: Partial<ServiceHealth>): void {
    const existing = this.services.get(name);
    if (!existing) return;

    const prev = existing.status;
    Object.assign(existing, health, { lastCheckAt: now() });

    // Detect status changes
    if (prev !== existing.status) {
      const alert: HealthAlert = {
        level: existing.status === 'unhealthy' ? 'critical' : existing.status === 'degraded' ? 'warning' : 'info',
        source: name,
        message: `Service status changed: ${prev} → ${existing.status}`,
        timestamp: now(),
      };
      this._addAlert(alert);
      this.emit('status-change', alert);
    }
  }

  deregisterService(name: string): void {
    this.services.delete(name);
  }

  // ── Health check ──────────────────────────────────────────────────────────
  private async _performCheck(): Promise<void> {
    const systemHealth = this._getSystemHealth();
    const services = Array.from(this.services.values());

    // System-level checks
    if (systemHealth.memoryPercentUsed > this.config.memoryCriticalPercent) {
      this._addAlert({
        level: 'critical',
        source: 'system',
        message: `Memory usage critical: ${systemHealth.memoryPercentUsed.toFixed(1)}%`,
        timestamp: now(),
      });
    } else if (systemHealth.memoryPercentUsed > this.config.memoryWarningPercent) {
      this._addAlert({
        level: 'warning',
        source: 'system',
        message: `Memory usage high: ${systemHealth.memoryPercentUsed.toFixed(1)}%`,
        timestamp: now(),
      });
    }

    if (systemHealth.cpuLoadAvg[0]! > this.config.cpuCriticalPercent) {
      this._addAlert({
        level: 'critical',
        source: 'system',
        message: `CPU load critical: ${systemHealth.cpuLoadAvg[0]!.toFixed(1)}`,
        timestamp: now(),
      });
    }

    if (systemHealth.diskFreeGB < this.config.diskWarningGB) {
      this._addAlert({
        level: 'warning',
        source: 'system',
        message: `Low disk space: ${systemHealth.diskFreeGB.toFixed(1)} GB free`,
        timestamp: now(),
      });
    }

    // Determine overall status
    const unhealthyCount = services.filter(s => s.status === 'unhealthy').length;
    const degradedCount = services.filter(s => s.status === 'degraded').length;

    let overall: HealthReport['overall'] = 'healthy';
    if (unhealthyCount > 0) overall = 'unhealthy';
    else if (degradedCount > 0) overall = 'degraded';

    const report: HealthReport = {
      overall,
      services,
      system: systemHealth,
      alerts: [...this.alerts].slice(-10),
    };

    this.emit('health:report', report);
  }

  private _getSystemHealth(): SystemHealth {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const loadAvg = os.loadavg();

    // Rough disk space estimate (Node.js doesn't expose this directly)
    const diskFreeGB = 50; // Placeholder — real impl uses platform-specific APIs

    return {
      platform: process.platform,
      arch: process.arch,
      totalMemoryMB: Math.round(totalMem / (1024 * 1024)),
      usedMemoryMB: Math.round(usedMem / (1024 * 1024)),
      freeMemoryMB: Math.round(freeMem / (1024 * 1024)),
      memoryPercentUsed: Math.round(usedMem / totalMem * 1000) / 10,
      cpuLoadAvg: loadAvg.map(l => Math.round(l * 100) / 100),
      cpuCores: os.cpus().length,
      diskFreeGB,
      networkInterfaces: Object.keys(os.networkInterfaces()).length,
      titanVersion: TITAN_VERSION,
      daemonUptimeMs: Math.round(process.uptime() * 1000),
      checkedAt: now(),
    };
  }

  private _addAlert(alert: HealthAlert): void {
    this.alerts.push(alert);
    if (this.alerts.length > this.config.alertHistorySize) {
      this.alerts.splice(0, this.alerts.length - this.config.alertHistorySize);
    }
    this.emit('alert', alert);
  }

  // ── Public API ────────────────────────────────────────────────────────────
  getReport(): HealthReport {
    const services = Array.from(this.services.values());
    const system = this._getSystemHealth();
    const unhealthyCount = services.filter(s => s.status === 'unhealthy').length;
    const degradedCount = services.filter(s => s.status === 'degraded').length;

    let overall: HealthReport['overall'] = 'healthy';
    if (unhealthyCount > 0) overall = 'unhealthy';
    else if (degradedCount > 0) overall = 'degraded';

    return {
      overall,
      services,
      system,
      alerts: [...this.alerts].slice(-10),
    };
  }

  getServiceHealth(name: string): ServiceHealth | undefined {
    return this.services.get(name);
  }

  getAlerts(level?: HealthAlert['level']): HealthAlert[] {
    if (level) return this.alerts.filter(a => a.level === level);
    return [...this.alerts];
  }
}
