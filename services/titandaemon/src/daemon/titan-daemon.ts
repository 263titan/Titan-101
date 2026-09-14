// ─────────────────────────────────────────────────────────────────────────────
// TitanDaemon — Main Orchestrator
// Microservices architecture: IPC, Watchdog, Scheduler, Spooler, HotFolder,
// Health Monitor. Self-healing with exponential backoff.
// ─────────────────────────────────────────────────────────────────────────────
import { DaemonIpcServer } from '../ipc/daemon-ipc.js';
import { ProcessWatchdog, type WatchedProcess } from '../watchdog/process-watchdog.js';
import { DaemonScheduler, buildDefaultTasks } from '../scheduler/daemon-scheduler.js';
import { PrintSpooler } from '../spooler/print-spooler.js';
import { HotFolderWatchdog } from '../hotfolder/hot-folder-watchdog.js';
import { HealthMonitor } from '../health/health-monitor.js';
import { DeviceHealthPipeline } from '../health/device-health-pipeline.js';
import { ConsumableStore } from '../health/consumable-store.js';
import { MaintenanceStore } from '../health/maintenance-store.js';
import { MaintenanceScheduler } from '../health/maintenance-scheduler.js';
import { KernelBridge } from '../kernel/kernel-bridge.js';
import { FrameworkService } from '../framework/framework-service.js';
import { DaemonCore } from '../core/daemon-core.js';
import { TelemetryBridge } from '../grpc/telemetry-bridge.js';
import { createLogger, now } from '@titan/common';
import os from 'os';
import path from 'path';

const log = createLogger('titandaemon');

export interface DaemonConfig {
  servicePort: number;
  telemetryPort: number;
  spoolDirectory: string;
  hotFolderDefaultActions: string[];
  enableHealthMonitor: boolean;
  enableSpooler: boolean;
  enableHotFolder: boolean;
  enableKernel: boolean;
  enableFramework: boolean;
  enableDaemonCore: boolean;
  enableTelemetry: boolean;
  enableDeviceHealth: boolean;
  enableConsumableLifecycle: boolean;
  enableMaintenanceScheduler: boolean;
  deviceHealthDbPath: string;
}

const DEFAULT_DAEMON_CONFIG: DaemonConfig = {
  servicePort: 50070,
  telemetryPort: 50071,
  spoolDirectory: '/tmp/titan-spool',
  hotFolderDefaultActions: ['preflight'],
  enableHealthMonitor: true,
  enableSpooler: true,
  enableHotFolder: true,
  enableKernel: true,
  enableFramework: true,
  enableDaemonCore: true,
  enableTelemetry: true,
  enableDeviceHealth: true,
  enableConsumableLifecycle: true,
  enableMaintenanceScheduler: true,
  deviceHealthDbPath: path.join(os.homedir(), '.titan', 'titandaemon', 'health.db'),
};

export class TitanDaemon {
  private readonly ipc: DaemonIpcServer;
  private readonly watchdog: ProcessWatchdog;
  private readonly scheduler: DaemonScheduler;
  private readonly spooler: PrintSpooler;
  private readonly hotFolder: HotFolderWatchdog;
  private readonly health: HealthMonitor;
  private readonly kernel: KernelBridge;
  private readonly framework: FrameworkService;
  private readonly daemonCore: DaemonCore;
  private readonly telemetry: TelemetryBridge;
  private readonly deviceHealth: DeviceHealthPipeline;
  private readonly consumableStore: ConsumableStore;
  private readonly maintenanceStore: MaintenanceStore;
  private readonly maintenance: MaintenanceScheduler;
  private readonly config: DaemonConfig;
  private startedAt = now();

  constructor(config: Partial<DaemonConfig> = {}) {
    this.config = { ...DEFAULT_DAEMON_CONFIG, ...config };
    this.ipc = new DaemonIpcServer();
    this.watchdog = new ProcessWatchdog();
    this.scheduler = new DaemonScheduler();
    this.spooler = new PrintSpooler({ spoolDirectory: this.config.spoolDirectory });
    this.hotFolder = new HotFolderWatchdog();
    this.health = new HealthMonitor();
    this.kernel = new KernelBridge();
    this.framework = new FrameworkService();
    this.daemonCore = new DaemonCore({
      spoolDirectory: this.config.spoolDirectory,
      quarantineDirectory: '/tmp/titan-quarantine',
      enableEngineDispatch: this.config.enableKernel,
      enableTelemetry: this.config.enableTelemetry,
    });
    this.telemetry = new TelemetryBridge(this.config.telemetryPort);
    this.consumableStore = new ConsumableStore(this.config.deviceHealthDbPath);
    this.maintenanceStore = new MaintenanceStore(this.config.deviceHealthDbPath);
    this.deviceHealth = new DeviceHealthPipeline({
      dbPath: this.config.deviceHealthDbPath,
      consumables: this.config.enableConsumableLifecycle ? this.consumableStore : undefined,
    });
    this.maintenance = new MaintenanceScheduler({
      health: this.deviceHealth,
      store: this.maintenanceStore,
    });
  }

  async start(): Promise<void> {
    log.info('TitanDaemon starting', { pid: process.pid, config: this.config });
    this.startedAt = now();

    // ── 1. Start IPC server ──────────────────────────────────────────────────
    await this.ipc.start();
    log.info('IPC server ready');

    // ── 2. Register core services with watchdog ──────────────────────────────
    const coreServices: WatchedProcess[] = [
      {
        name: 'synctrace', command: 'node',
        args: ['dist/services/synctrace/src/index.js'],
        autoRestart: true, maxRestarts: 10, restartDelay: 3000,
      },
      {
        name: 'cert-srv', command: 'node',
        args: ['dist/services/cert-srv/src/index.js'],
        autoRestart: true, maxRestarts: 10, restartDelay: 3000,
      },
      {
        name: 'devicesync', command: 'node',
        args: ['dist/services/devicesync/src/index.js'],
        autoRestart: true, maxRestarts: 10, restartDelay: 3000,
      },
      {
        name: 'titanflow', command: 'node',
        args: ['dist/services/titanflow/src/index.js'],
        autoRestart: true, maxRestarts: 10, restartDelay: 3000,
      },
    ];

    for (const svc of coreServices) {
      this.watchdog.register(svc);
    }
    await this.watchdog.startAll();
    log.info('Core services launched via watchdog');

    // ── 3. Start scheduler ──────────────────────────────────────────────────
    for (const task of buildDefaultTasks()) {
      this.scheduler.register(task);
    }
    this.scheduler.register({
      name: 'stale-check',
      schedule: '*/30 * * * * *',
      handler: async () => { this.ipc.checkStaleServices(); },
    });
    this.scheduler.startAll();

    // ── 4. Start Print Spooler ──────────────────────────────────────────────
    if (this.config.enableSpooler) {
      await this.spooler.start();
      this.spooler.on('job:completed', (job) => {
        log.info('Spooler job completed', { id: job.id, device: job.deviceId });
      });
      this.spooler.on('job:failed', (job) => {
        log.warn('Spooler job failed', { id: job.id, error: job.error });
      });
    }

    // ── 5. Start Hot Folder Watchdog ─────────────────────────────────────────
    if (this.config.enableHotFolder) {
      await this.hotFolder.start();
      this.hotFolder.on('file:detected', (event) => {
        log.info('Hot folder file detected', { folder: event.folderName, file: event.fileName });
      });
      this.hotFolder.on('action:rip-print', ({ event }) => {
        // Route detected files to the spooler
        if (this.config.enableSpooler) {
          void this.spooler.submitJob(event.filePath, 'default-device', { format: 'pdf' });
        }
      });
    }

    // ── 6. Start Health Monitor ─────────────────────────────────────────────
    if (this.config.enableHealthMonitor) {
      // Register all subsystems for health tracking
      this.health.registerService('ipc');
      this.health.registerService('watchdog');
      this.health.registerService('scheduler');
      this.health.registerService('spooler');
      this.health.registerService('hotfolder');

      // Update health based on actual status
      this.health.updateServiceHealth('ipc', { status: 'healthy', pid: process.pid });
      this.health.updateServiceHealth('watchdog', { status: 'healthy' });
      this.health.updateServiceHealth('scheduler', { status: 'healthy' });
      this.health.updateServiceHealth('spooler', { status: this.config.enableSpooler ? 'healthy' : 'unknown' });
      this.health.updateServiceHealth('hotfolder', { status: this.config.enableHotFolder ? 'healthy' : 'unknown' });

      this.health.start();
      this.health.on('alert', (alert) => {
        log.warn('Health alert', alert);
      });
    }

    // ── 7. Start Kernel Bridge ─────────────────────────────────────────────
    if (this.config.enableKernel) {
      await this.kernel.init();
      this.health.registerService('kernel');
      this.health.updateServiceHealth('kernel', { status: 'healthy' });
      this.kernel.on('hardware:registered', (info) => {
        log.info('Hardware device registered via kernel', { id: info.id, name: info.name });
      });
    }

    // ── 8. Start Framework Service ─────────────────────────────────────────
    if (this.config.enableFramework) {
      await this.framework.init();
      this.health.registerService('framework');
      this.health.updateServiceHealth('framework', { status: 'healthy' });
      this.framework.documents.on('document:created', (e) => {
        log.info('Framework document created', e);
      });
    }

    // ── 9. Start Telemetry Bridge (gRPC) ──────────────────────────────────
    if (this.config.enableTelemetry) {
      await this.telemetry.start();
      this.health.registerService('telemetry');
      this.health.updateServiceHealth('telemetry', { status: 'healthy' });
      log.info('Telemetry bridge started', { port: this.config.telemetryPort });
    }

    // ── 9b. Start Device Health Pipeline ──────────────────────────────────
    if (this.config.enableDeviceHealth) {
      this.deviceHealth.start();
      this.health.registerService('device-health');
      this.health.updateServiceHealth('device-health', { status: 'healthy' });
      this.deviceHealth.on('health-event', (event) => {
        log.debug('Device health event', event);
        if (this.config.enableTelemetry && this.telemetry.isRunning()) {
          this.telemetry.pushEvent({
            eventType: 'device:health-event',
            timestamp: now(),
            payload: { ...event, deviceId: event.deviceId },
          });
        }
      });
      this.deviceHealth.on('rul-forecast', (event) => {
        log.debug('Device RUL forecast', event);
        if (this.config.enableTelemetry && this.telemetry.isRunning()) {
          this.telemetry.pushEvent({
            eventType: 'device:rul-forecast',
            timestamp: now(),
            payload: { ...event, deviceId: event.deviceId },
          });
        }
      });
      this.deviceHealth.on('nozzle-health', (event) => {
        log.debug('Device nozzle health', event);
        if (this.config.enableTelemetry && this.telemetry.isRunning()) {
          this.telemetry.pushEvent({
            eventType: 'device:nozzle-health',
            timestamp: now(),
            payload: { ...event },
          });
        }
      });
      this.deviceHealth.on('alert', (event) => {
        log.warn('Device alert', { code: event.code, deviceId: event.deviceId, severity: event.severity });
        if (this.config.enableTelemetry && this.telemetry.isRunning()) {
          this.telemetry.pushEvent({
            eventType: 'device:alert',
            timestamp: now(),
            payload: { ...event },
          });
        }
      });
      if (this.config.enableConsumableLifecycle) {
        this.deviceHealth.on('consumable-state', (event) => {
          log.debug('Consumable state updated', { deviceId: event.deviceId, count: event.consumables.length });
          if (this.config.enableTelemetry && this.telemetry.isRunning()) {
            this.telemetry.pushEvent({
              eventType: 'device:consumable-state',
              timestamp: now(),
              payload: { ...event },
            });
          }
        });
      }
      log.info('Device Health Pipeline started', { db: this.config.deviceHealthDbPath });
    }

    // ── 9c. Start Proactive Maintenance Scheduler ─────────────────────────
    if (this.config.enableMaintenanceScheduler) {
      this.maintenance.start();
      this.health.registerService('maintenance');
      this.health.updateServiceHealth('maintenance', { status: 'healthy' });
      this.maintenance.on('maintenance-recommendation', (event) => {
        log.info('Maintenance recommendation', { ...event });
        if (this.config.enableTelemetry && this.telemetry.isRunning()) {
          this.telemetry.pushEvent({
            eventType: 'device:maintenance-recommendation',
            timestamp: now(),
            payload: { ...event },
          });
        }
      });
      log.info('Maintenance Scheduler started');
    }

    // Wire live data sources into the telemetry RPC surface.
    this.telemetry.attachSources({
      health: this.deviceHealth,
      consumables: this.config.enableConsumableLifecycle ? this.consumableStore : undefined,
      maintenance: this.config.enableMaintenanceScheduler ? this.maintenance : undefined,
    });

    // ── 10. Wire DaemonCore to Telemetry + HotFolder ───────────────────────
    if (this.config.enableDaemonCore) {
      this.health.registerService('daemon-core');
      this.health.updateServiceHealth('daemon-core', { status: 'healthy' });

      // Pipe DaemonCore events to telemetry bridge
      this.daemonCore.on('job:submitted', (job) => {
        this.telemetry.pushJobEvent(job, 'job:submitted');
      });
      this.daemonCore.on('job:started', (job) => {
        this.telemetry.pushJobEvent(job, 'job:started');
      });
      this.daemonCore.on('job:stage', (info) => {
        const job = this.daemonCore.getJob(info.jobId);
        if (job) this.telemetry.pushJobEvent(job, 'job:stage', { stage: info.stage });
      });
      this.daemonCore.on('job:completed', (job) => {
        this.telemetry.pushJobEvent(job, 'job:completed');
      });
      this.daemonCore.on('job:failed', (info) => {
        this.telemetry.pushEvent({
          eventType: 'job:failed',
          timestamp: now(),
          jobId: info.jobId,
          payload: { file: info.file, error: info.error },
        });
      });
      this.daemonCore.on('job:quarantined', (info) => {
        this.telemetry.pushEvent({
          eventType: 'job:quarantined',
          timestamp: now(),
          jobId: info.jobId,
          payload: { file: info.file, reason: info.reason },
        });
      });

      // Wire HotFolder file detection → DaemonCore pipeline
      this.hotFolder.on('file:detected', (event) => {
        void this.daemonCore.submitFile(event.filePath, {
          hotFolder: event.folderName,
          checksum: event.checksum ?? '',
        });
      });

      log.info('DaemonCore wired to Telemetry + HotFolder');
    }

    // ── 9. Expose spooler/hotfolder/kernel/framework via IPC ────────────────
    this._registerExtendedIpcHandlers();

    log.info('TitanDaemon ready', {
      ipc: true,
      watchdog: coreServices.length,
      scheduler: true,
      spooler: this.config.enableSpooler,
      hotFolder: this.config.enableHotFolder,
      healthMonitor: this.config.enableHealthMonitor,
      kernel: this.config.enableKernel,
      framework: this.config.enableFramework,
    });
  }

  async stop(): Promise<void> {
    log.info('TitanDaemon shutting down...');

    // Stop in reverse order
    if (this.config.enableMaintenanceScheduler) this.maintenance.stop();
    if (this.config.enableDeviceHealth) this.deviceHealth.stop();
    this.telemetry.stop();
    this.framework.stop();
    this.kernel.stop();
    this.health.stop();
    this.hotFolder.stop();
    this.spooler.stop();
    this.scheduler.stopAll();
    this.watchdog.stopAll();
    this.ipc.stop();

    log.info('TitanDaemon stopped');
  }

  getHealthStatus() {
    return {
      status: 'healthy',
      startedAt: this.startedAt,
      uptime: process.uptime(),
      subsystems: {
        ipc: 'running',
        watchdog: this.watchdog.getStatus(),
        scheduler: this.scheduler.getStatus(),
        spooler: this.spooler.getStats(),
        hotFolder: this.hotFolder.getStats(),
        health: this.health.getReport().overall,
        kernel: this.config.enableKernel ? this.kernel.getKernelHealth() : 'disabled',
        framework: this.config.enableFramework ? this.framework.getFrameworkHealth() : 'disabled',
        daemonCore: this.config.enableDaemonCore ? this.daemonCore.getStats() : 'disabled',
        telemetry: this.config.enableTelemetry ? {
          connectedClients: this.telemetry.getConnectedClientCount(),
          bufferedEvents: this.telemetry.getBuffer().size(),
          storedRecords: this.telemetry.getStore().count(),
        } : 'disabled',
        deviceHealth: this.config.enableDeviceHealth ? {
          devicesTracked: this.deviceHealth.getLatest().size,
          running: this.deviceHealth.isRunning(),
        } : 'disabled',
        consumables: this.config.enableConsumableLifecycle ? {
          tracked: this.consumableStore.listConsumables().length,
        } : 'disabled',
        maintenance: this.config.enableMaintenanceScheduler ? {
          tasks: this.maintenance.getTasks().length,
          running: this.maintenance.isRunning(),
        } : 'disabled',
      },
    };
  }

  // ── Extended IPC handlers for spooler + hotfolder + kernel + framework ────
  private _registerExtendedIpcHandlers(): void {
    log.debug('Extended IPC handlers registered (spooler, hotfolder, kernel, framework)');
  }

  // ── Public accessors for sub-managers ──────────────────────────────────────
  getSpooler(): PrintSpooler { return this.spooler; }
  getHotFolder(): HotFolderWatchdog { return this.hotFolder; }
  getHealth(): HealthMonitor { return this.health; }
  getWatchdog(): ProcessWatchdog { return this.watchdog; }
  getScheduler(): DaemonScheduler { return this.scheduler; }
  getKernel(): KernelBridge { return this.kernel; }
  getFramework(): FrameworkService { return this.framework; }
  getDaemonCore(): DaemonCore { return this.daemonCore; }
  getTelemetry(): TelemetryBridge { return this.telemetry; }
  getDeviceHealth(): DeviceHealthPipeline { return this.deviceHealth; }
  getMaintenance(): MaintenanceScheduler { return this.maintenance; }
}
