import * as grpc from '@grpc/grpc-js';
import http from 'http';
import { createLogger, generateId, SERVICE_PORTS, now, getHealthCheckPort } from '@titan/common';
import { DeviceRegistry } from './drivers/device-registry.js';
import type { RegisteredDevice } from './drivers/device-registry.js';
import { DriverManager } from './drivers/driver-manager.js';
import { RolandDriver } from './drivers/roland-driver.js';
import { MimakiDriver } from './drivers/mimaki-driver.js';
import { HpLatexDriver } from './drivers/hp-latex-driver.js';
import { HosonXp600Driver } from './drivers/hoson-xp600-driver.js';
import { UsbDiscovery } from './discovery/usb-discovery.js';
import { EthernetDiscovery } from './discovery/ethernet-discovery.js';
import { MockRasterStream } from './mock-raster-stream.js';
import { TcpPrintServer } from './tcp-print-server.js';
import {
  getExtendedProfileByModel,
  getExtendedProfileById,
  findExtendedProfileByUsbId,
  findExtendedPrinterProfileByUsbId,
  matchExtendedModel,
} from '@titan/motion-hal';
import {
  DeviceSyncServiceService,
  ConnectionType,
  DeviceState,
  type DeviceStatusResponse,
  type CutterProfileResponse,
  type RasterTileResponse,
  type InkLevel,
} from '@titan/networking';

const log = createLogger('devicesync');
const PORT = SERVICE_PORTS.DEVICESYNC;

function toDeviceState(state: string): DeviceState {
  switch (state.toLowerCase()) {
    case 'offline': return DeviceState.DEVICE_STATE_OFFLINE;
    case 'busy': return DeviceState.DEVICE_STATE_BUSY;
    case 'error': return DeviceState.DEVICE_STATE_ERROR;
    case 'idle': return DeviceState.DEVICE_STATE_IDLE;
    default: return DeviceState.DEVICE_STATE_UNSPECIFIED;
  }
}

function toInkLevels(device: RegisteredDevice): InkLevel[] {
  return device.inkLevels.map(l => ({
    color: l.channel,
    percentRemaining: l.percentRemaining,
    isLow: l.percentRemaining < 15,
  }));
}

function toDeviceStatusResponse(
  device: RegisteredDevice,
  opts: { connectionType: ConnectionType; isConnected: boolean; isListening: boolean; baudRate: number },
): DeviceStatusResponse {
  const profile = getExtendedProfileByModel(device.model);
  return {
    deviceId: device.id,
    brand: device.vendor,
    model: device.model,
    portAddress: device.address,
    connectionType: opts.connectionType,
    isConnected: opts.isConnected,
    isListening: opts.isListening,
    baudRate: opts.baudRate || profile?.defaultBaudRate || 0,
    state: toDeviceState(device.state),
    inkLevels: toInkLevels(device),
    currentJobId: device.currentJobId ?? '',
    jobProgress: device.jobProgress ?? 0,
    errorCodes: device.errorCodes,
    lastSeenAt: Date.parse(device.lastSeenAt) || 0,
    // Only present when the driver reported live sensors — never synthesized.
    ...(device.sensors ? {
      sensorTelemetry: {
        temperatureCelsius: device.sensors.temperatureCelsius ?? 0,
        voltageVolts: device.sensors.voltageVolts ?? 0,
        vibrationRms: device.sensors.vibrationRms ?? 0,
        dutyCycle: device.sensors.dutyCycle ?? 0,
        motorLoad: device.sensors.motorLoad ?? 0,
        carriageVelocityMms: device.sensors.carriageVelocityMms ?? 0,
        sampledAt: device.sensors.sampledAt ?? (Date.parse(device.lastSeenAt) || 0),
      },
    } : {}),
  };
}

function upsertDiscoveredDevice(
  registry: DeviceRegistry,
  seed: Pick<RegisteredDevice, 'vendor' | 'model' | 'type' | 'address'>,
): RegisteredDevice {
  const existing = registry.list().find(d => d.address === seed.address);
  if (existing) return existing;
  const device: RegisteredDevice = {
    id: generateId(),
    name: `${seed.vendor} ${seed.model}`,
    vendor: seed.vendor,
    model: seed.model,
    type: seed.type,
    protocol: seed.address.includes(':') && seed.address.includes('.') ? 'ethernet' : 'usb',
    address: seed.address,
    driverVersion: '1.0.0',
    state: 'idle',
    inkLevels: [],
    errorCodes: [],
    capabilities: { maxWidthMm: 0, colorChannels: [], maxDpi: 0, supportsCut: true, supportsPrint: false },
    connectedAt: now(),
    lastSeenAt: now(),
  };
  registry.register(device);
  return device;
}

function toCutterProfileResponse(p: NonNullable<ReturnType<typeof getExtendedProfileById>>): CutterProfileResponse {
  return {
    profileId: p.profileId,
    brand: p.brand,
    model: p.models[0] ?? p.profileId,
    protocol: p.protocol,
    // Motor step resolution (steps/mm) — vector axis movement, not raster DPI.
    stepResolutionPerMm: p.nativeStepsPerInch / 25.4,
    maxBedWidthMm: p.maxBedWidthMm,
    maxBedLengthMm: p.maxBedLengthMm,
    supportsArms: p.capabilities.supportsArms,
    defaultBladeOffsetMm: p.defaultBladeOffsetMm,
    defaultOvercutMm: p.defaultOvercutMm,
    registrationDefaults: {
      markType: p.armsConfig.markType,
      markSizeMm: p.armsConfig.markSizeMm,
      markThicknessMm: p.armsConfig.markThicknessMm,
      offsetAroundDesignMm: p.armsConfig.offsetAroundDesignMm,
      useSegmentMarks: p.armsConfig.useSegmentMarks,
      maxYStepMm: p.armsConfig.maxYStepMm,
      minMarksRequired: p.armsConfig.minMarksRequired,
      maxMarksAllowed: p.armsConfig.maxMarksAllowed,
    },
    capabilities: {
      protocols: [...p.capabilities.protocols],
      cutModes: [...p.capabilities.cutModes],
      supportsArms: p.capabilities.supportsArms,
      supportsOvercut: p.capabilities.supportsOvercut,
      supportsWeedingLines: p.capabilities.supportsWeedingLines,
      maxSpeedMms: p.capabilities.maxSpeedMms,
      maxPressureGrams: p.capabilities.maxPressureGrams,
      maxToolPositions: p.capabilities.maxToolPositions,
    },
    supportedMedia: [...p.supportedMedia],
  };
}

async function main(): Promise<void> {
  const registry = new DeviceRegistry();
  const driverManager = new DriverManager();

  driverManager.register('Roland', new RolandDriver());
  driverManager.register('Mimaki', new MimakiDriver());
  driverManager.register('HP', new HpLatexDriver());
  driverManager.register('Hoson', new HosonXp600Driver());

  const usb = new UsbDiscovery();
  const eth = new EthernetDiscovery();
  const [usbDevices, ethDevices] = await Promise.all([usb.scan(), eth.scan()]);
  log.info('USB devices discovered', { count: usbDevices.length, devices: usbDevices.map(d => d.serialNumber) });
  log.info('Ethernet devices discovered', { count: ethDevices.length, devices: ethDevices.map(d => d.address) });

  const server = new grpc.Server();

  server.addService(DeviceSyncServiceService as unknown as grpc.ServiceDefinition, {
    listDevices: (_call: grpc.ServerUnaryCall<object, object>, cb: grpc.sendUnaryData<object>) => {
      cb(null, {
        devices: registry.list().map(d => ({
          deviceId: d.id,
          vendor: d.vendor,
          model: d.model,
          type: d.type,
          connected: d.state !== 'offline',
        })),
      });
    },

    getDeviceStatus: (call: grpc.ServerUnaryCall<{ deviceId: string }, object>, cb: grpc.sendUnaryData<DeviceStatusResponse>) => {
      const d = registry.get(call.request.deviceId);
      if (!d) { cb({ code: grpc.status.NOT_FOUND, message: `Device '${call.request.deviceId}' not found` }); return; }
      cb(null, toDeviceStatusResponse(d, { connectionType: ConnectionType.CONNECTION_TYPE_TCPIP, isConnected: d.state !== 'offline', isListening: false, baudRate: 0 }));
    },

    watchDevice: (call: grpc.ServerWritableStream<{ deviceId: string }, DeviceStatusResponse>) => {
      const id = call.request.deviceId;
      const timer = setInterval(() => {
        const d = registry.get(id);
        if (!d) { call.end(); clearInterval(timer); return; }
        d.lastSeenAt = now();
        d.inkLevels.forEach(l => { l.percentRemaining = Math.max(0, l.percentRemaining - 0.002); });
        call.write(toDeviceStatusResponse(d, { connectionType: ConnectionType.CONNECTION_TYPE_TCPIP, isConnected: true, isListening: false, baudRate: 0 }));
      }, 500);
      call.on('cancelled', () => clearInterval(timer));
      call.on('close', () => clearInterval(timer));
    },

    cancelJob: (call: grpc.ServerUnaryCall<{ jobId: string }, object>, cb: grpc.sendUnaryData<{ success: boolean }>) => {
      for (const d of registry.list()) { if (d.currentJobId === call.request.jobId) { registry.updateStatus(d.id, { state: 'idle', currentJobId: undefined, jobProgress: undefined }); break; } }
      cb(null, { success: true });
    },

    sendJob: (call: grpc.ServerUnaryCall<{ deviceId: string; jobId: string; data: Uint8Array }, object>, cb: grpc.sendUnaryData<{ success: boolean; jobId: string }>) => {
      const d = registry.get(call.request.deviceId);
      if (!d) { cb({ code: grpc.status.NOT_FOUND, message: `Device '${call.request.deviceId}' not found` }); return; }
      const driver = driverManager.get(d.vendor);
      if (!driver) { cb({ code: grpc.status.FAILED_PRECONDITION, message: `No driver loaded for vendor '${d.vendor}'` }); return; }
      const jobId = call.request.jobId || generateId();
      const payload = typeof call.request.data === 'string'
        ? Buffer.from(call.request.data)
        : Buffer.from(call.request.data ?? []);
      driver.sendJob(payload).then((driverJobId: string) => {
        registry.updateStatus(d.id, { state: 'busy', currentJobId: jobId, jobProgress: 0 });
        log.info('Job sent to device', { deviceId: d.id, jobId, driverJobId });
        cb(null, { success: true, jobId });
      }).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        log.error('Failed to send job', new Error(msg), { deviceId: d.id });
        cb({ code: grpc.status.INTERNAL, message: msg });
      });
    },

    loadDriver: (call: grpc.ServerUnaryCall<{ vendor: string; model: string }, object>, cb: grpc.sendUnaryData<{ success: boolean }>) => {
      const { vendor, model } = call.request;
      const existing = driverManager.get(vendor);
      if (!existing) { cb({ code: grpc.status.NOT_FOUND, message: `No driver registered for vendor '${vendor}'` }); return; }
      log.info('Driver loaded', { vendor, model });
      cb(null, { success: true });
    },

    streamRasterTiles: (call: grpc.ServerWritableStream<{ totalTiles?: number; tileWidthPx?: number; tileHeightPx?: number; dpi?: number }, RasterTileResponse>) => {
      const req = call.request;
      const stream = new MockRasterStream({
        tileWidthPx: req.tileWidthPx || 2560,
        tileHeightPx: req.tileHeightPx || 256,
        dpi: req.dpi || 720,
        tileIntervalMs: 30,
      }, req.totalTiles || 80);

      stream.on('tile', ({ metadata, buffer }: { metadata: Record<string, number | string>; buffer: Buffer }) => {
        call.write({
          tileId: String(metadata.tileId),
          jobId: String(metadata.jobId),
          pageIndex: Number(metadata.pageIndex),
          tileIndex: Number(metadata.tileIndex),
          widthPx: Number(metadata.widthPx),
          heightPx: Number(metadata.heightPx),
          channels: Number(metadata.channels),
          bitsPerSample: Number(metadata.bitsPerSample),
          dpi: Number(metadata.dpi),
          totalTiles: Number(metadata.totalTiles),
          data: buffer,
        });
      });

      stream.on('stream:complete', (info: { jobId: string; totalTiles: number }) => {
        log.info('Raster stream complete', { jobId: info.jobId, tiles: info.totalTiles });
        call.end();
      });

      stream.start();
      call.on('cancelled', () => stream.stop());
      call.on('close', () => stream.stop());
    },

    // Live auto-detection streaming
    streamConnectedDevices: (call: grpc.ServerWritableStream<{ includeOffline?: boolean; pollIntervalMs?: number }, DeviceStatusResponse>) => {
      const req = call.request;
      const includeOffline = req.includeOffline ?? false;
      const pollInterval = req.pollIntervalMs || 1000;

      log.info('Starting device stream', { includeOffline, pollInterval });

      const streamDevices = async () => {
        try {
          const [usbList, ethList] = await Promise.all([usb.scan(), eth.scan()]);

          for (const usbDev of usbList) {
            const usbMatch = findExtendedProfileByUsbId(usbDev.vendorId, usbDev.productId);
            if (usbMatch) {
              const { profile, defaultModel } = usbMatch;
              const device = upsertDiscoveredDevice(registry, {
                vendor: profile.brand,
                model: matchExtendedModel(profile, {
                  productName: usbDev.productName,
                  serialNumber: usbDev.serialNumber,
                }, defaultModel),
                type: 'cutter',
                // Prefer the device's real COM port so the UI can open it directly.
                address: usbDev.portPath ?? usbDev.address,
              });
              call.write(toDeviceStatusResponse(device, { connectionType: ConnectionType.CONNECTION_TYPE_SERIAL_USB, isConnected: true, isListening: true, baudRate: profile.defaultBaudRate }));
              continue;
            }

            // Printer-class buses (Hoson XP600 pin VID 0x04B4 / PID 0x5448).
            const printerProfile = findExtendedPrinterProfileByUsbId(usbDev.vendorId, usbDev.productId);
            if (printerProfile) {
              const device = upsertDiscoveredDevice(registry, {
                vendor: printerProfile.brand,
                model: printerProfile.model,
                type: 'printer',
                address: usbDev.portPath ?? usbDev.address,
              });
              call.write(toDeviceStatusResponse(device, { connectionType: ConnectionType.CONNECTION_TYPE_SERIAL_USB, isConnected: true, isListening: true, baudRate: 0 }));
              continue;
            }
            // Not a known cutter/printer — skip generic USB noise
          }

          for (const ethDev of ethList) {
            const device = upsertDiscoveredDevice(registry, {
              vendor: ethDev.vendor ?? 'Unknown',
              model: 'Ethernet Device',
              type: 'printer',
              address: `${ethDev.address}:${ethDev.port}`,
            });
            call.write(toDeviceStatusResponse(device, { connectionType: ConnectionType.CONNECTION_TYPE_TCPIP, isConnected: true, isListening: true, baudRate: 0 }));
          }

          if (includeOffline) {
            for (const device of registry.list().filter(d => d.state === 'offline')) {
              call.write(toDeviceStatusResponse(device, { connectionType: device.protocol === 'ethernet' ? ConnectionType.CONNECTION_TYPE_TCPIP : ConnectionType.CONNECTION_TYPE_SERIAL_USB, isConnected: false, isListening: false, baudRate: 0 }));
            }
          }
        } catch (error) {
          log.error('Error streaming devices', error instanceof Error ? error : new Error(String(error)));
        }
      };

      void streamDevices();
      const timer = setInterval(() => void streamDevices(), pollInterval);

      call.on('cancelled', () => { clearInterval(timer); log.info('Device stream cancelled'); });
      call.on('close', () => { clearInterval(timer); log.info('Device stream closed'); });
    },

    getCutterProfile: (call: grpc.ServerUnaryCall<{ profileId: string }, object>, cb: grpc.sendUnaryData<CutterProfileResponse>) => {
      const { profileId } = call.request;
      const profile = getExtendedProfileById(profileId) ?? getExtendedProfileByModel(profileId);

      if (!profile) {
        cb({ code: grpc.status.NOT_FOUND, message: `Profile '${profileId}' not found` });
        return;
      }

      cb(null, toCutterProfileResponse(profile));
    },
  });

  await new Promise<void>((res, rej) => { server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (err) => { if (err) { rej(err); return; } log.info('DeviceSync listening', { port: PORT }); res(); }); });

  const healthPort = getHealthCheckPort(PORT);
  const healthServer = http.createServer((_req, res) => {
    if (_req.method === 'GET' && _req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'devicesync', timestamp: new Date().toISOString() }));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  healthServer.listen(healthPort, '0.0.0.0', () => {
    log.info('Health check endpoint listening', { port: healthPort });
  });

  const TCP_PORT = (SERVICE_PORTS.DEVICESYNC ?? 50051) + 2000;
  const tcpServer = new TcpPrintServer(TCP_PORT);
  await tcpServer.start();
  tcpServer.on('job:start', (meta: { jobId: string; totalTiles: number }) => {
    log.info('TCP job received', { jobId: meta.jobId, tiles: meta.totalTiles });
  });
  tcpServer.on('tile:received', (info: { metadata: { tileId: string }; dataLength: number }) => {
    log.debug('TCP tile received', { tileId: info.metadata.tileId, bytes: info.dataLength });
  });
  tcpServer.on('job:end', (meta: { jobId: string }) => {
    log.info('TCP job ended', { jobId: meta.jobId, stats: tcpServer.stats() });
  });

  const shutdown = async () => { await tcpServer.stop(); await new Promise<void>(r => server.tryShutdown(() => r())); process.exit(0); };
  process.on('uncaughtException', (err) => {
    log.error('Uncaught exception', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    log.error('Unhandled rejection', new Error(String(reason)));
    process.exit(1);
  });
  process.on('SIGTERM', () => void shutdown()); process.on('SIGINT', () => void shutdown());
  log.info('DeviceSync ready', { devices: registry.list().length, drivers: driverManager.list() });
}
main().catch((e: unknown) => { log.error('DeviceSync fatal', e instanceof Error ? e : new Error(String(e))); process.exit(1); });
