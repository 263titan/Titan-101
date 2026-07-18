import * as grpc from '@grpc/grpc-js';
import http from 'http';
import { createLogger, generateId, SERVICE_PORTS, now } from '@titan/common';
import { DeviceRegistry } from './drivers/device-registry.js';
import { DriverManager } from './drivers/driver-manager.js';
import { RolandDriver } from './drivers/roland-driver.js';
import { MimakiDriver } from './drivers/mimaki-driver.js';
import { HpLatexDriver } from './drivers/hp-latex-driver.js';
import { UsbDiscovery } from './discovery/usb-discovery.js';
import { EthernetDiscovery } from './discovery/ethernet-discovery.js';
import { MockRasterStream } from './mock-raster-stream.js';
import { TcpPrintServer } from './tcp-print-server.js';

const log = createLogger('devicesync');
const PORT = SERVICE_PORTS.DEVICESYNC;

async function main(): Promise<void> {
  const registry = new DeviceRegistry();
  const driverManager = new DriverManager();

  driverManager.register('Roland', new RolandDriver());
  driverManager.register('Mimaki', new MimakiDriver());
  driverManager.register('HP', new HpLatexDriver());

  const usb = new UsbDiscovery();
  const eth = new EthernetDiscovery();
  const [usbDevices, ethDevices] = await Promise.all([usb.scan(), eth.scan()]);
  log.info('USB devices discovered', { count: usbDevices.length, devices: usbDevices.map(d => d.serialNumber) });
  log.info('Ethernet devices discovered', { count: ethDevices.length, devices: ethDevices.map(d => d.address) });

  const server = new grpc.Server();
  const mkMethod = (p: string, rs = false) => ({ path: p, requestStream: false, responseStream: rs, requestSerialize:(r: unknown)=>Buffer.from(JSON.stringify(r)), requestDeserialize:(b: Buffer)=>JSON.parse(b.toString()) as unknown, responseSerialize:(r: unknown)=>Buffer.from(JSON.stringify(r)), responseDeserialize:(b: Buffer)=>JSON.parse(b.toString()) as unknown });

  server.addService({ ListDevices:mkMethod('/titan.devicesync.v1.DeviceSync/ListDevices'), GetDeviceStatus:mkMethod('/titan.devicesync.v1.DeviceSync/GetDeviceStatus'), WatchDevice:mkMethod('/titan.devicesync.v1.DeviceSync/WatchDevice',true), CancelJob:mkMethod('/titan.devicesync.v1.DeviceSync/CancelJob'), SendJob:mkMethod('/titan.devicesync.v1.DeviceSync/SendJob'), LoadDriver:mkMethod('/titan.devicesync.v1.DeviceSync/LoadDriver'), StreamRasterTiles:mkMethod('/titan.devicesync.v1.DeviceSync/StreamRasterTiles',true) } as unknown as grpc.ServiceDefinition, {
    ListDevices: (_: unknown, cb: grpc.sendUnaryData<unknown>) => { cb(null, { devices: registry.list().map(d => ({ deviceId:d.id, vendor:d.vendor, model:d.model, type:d.type, connected:d.state !== 'offline' })) }); },
    GetDeviceStatus: (call: grpc.ServerUnaryCall<{deviceId:string},unknown>, cb: grpc.sendUnaryData<unknown>) => {
      const d = registry.get(call.request.deviceId);
      if (!d) { cb({ code: grpc.status.NOT_FOUND, message:`Device '${call.request.deviceId}' not found` }); return; }
      cb(null, { deviceId:d.id, state:d.state.toUpperCase(), inkLevels:d.inkLevels, currentJobId:d.currentJobId??'', jobProgress:d.jobProgress??0, errorCodes:d.errorCodes });
    },
    WatchDevice: (call: grpc.ServerWritableStream<{deviceId:string},unknown>) => {
      const id = call.request.deviceId;
      const timer = setInterval(() => {
        const d = registry.get(id);
        if (!d) { call.end(); clearInterval(timer); return; }
        d.lastSeenAt = now();
        d.inkLevels.forEach(l => { l.percentRemaining = Math.max(0, l.percentRemaining - 0.002); });
        call.write({ deviceId:d.id, state:d.state.toUpperCase(), inkLevels:d.inkLevels, currentJobId:d.currentJobId??'', jobProgress:d.jobProgress??0, errorCodes:d.errorCodes });
      }, 500);
      call.on('cancelled', () => clearInterval(timer));
      call.on('close',     () => clearInterval(timer));
    },
    CancelJob: (call: grpc.ServerUnaryCall<{jobId:string},unknown>, cb: grpc.sendUnaryData<unknown>) => {
      for (const d of registry.list()) { if (d.currentJobId === call.request.jobId) { registry.updateStatus(d.id, { state:'idle', currentJobId:undefined, jobProgress:undefined }); break; } }
      cb(null, { success: true });
    },
    SendJob: (call: grpc.ServerUnaryCall<{deviceId:string; jobId:string; data:string},unknown>, cb: grpc.sendUnaryData<unknown>) => {
      const d = registry.get(call.request.deviceId);
      if (!d) { cb({ code: grpc.status.NOT_FOUND, message:`Device '${call.request.deviceId}' not found` }); return; }
      const driver = driverManager.get(d.vendor);
      if (!driver) { cb({ code: grpc.status.FAILED_PRECONDITION, message:`No driver loaded for vendor '${d.vendor}'` }); return; }
      const jobId = call.request.jobId || generateId();
      driver.sendJob(Buffer.from(call.request.data, 'base64')).then((driverJobId) => {
        registry.updateStatus(d.id, { state:'busy', currentJobId:jobId, jobProgress:0 });
        log.info('Job sent to device', { deviceId:d.id, jobId, driverJobId });
        cb(null, { success: true, jobId });
      }).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        log.error('Failed to send job', new Error(msg), { deviceId:d.id });
        cb({ code: grpc.status.INTERNAL, message:msg });
      });
    },
    LoadDriver: (call: grpc.ServerUnaryCall<{vendor:string; model:string},unknown>, cb: grpc.sendUnaryData<unknown>) => {
      const { vendor, model } = call.request;
      const existing = driverManager.get(vendor);
      if (!existing) { cb({ code: grpc.status.NOT_FOUND, message:`No driver registered for vendor '${vendor}'` }); return; }
      log.info('Driver loaded', { vendor, model });
      cb(null, { success: true });
    },
    StreamRasterTiles: (call: grpc.ServerWritableStream<{totalTiles?:number; tileWidthPx?:number; tileHeightPx?:number; dpi?:number},unknown>) => {
      const req = call.request;
      const stream = new MockRasterStream({
        tileWidthPx: req.tileWidthPx ?? 2560,
        tileHeightPx: req.tileHeightPx ?? 256,
        dpi: req.dpi ?? 720,
        tileIntervalMs: 30,
      }, req.totalTiles ?? 80);

      stream.on('tile', ({ metadata, buffer }) => {
        call.write({
          tileId: metadata.tileId,
          jobId: metadata.jobId,
          pageIndex: metadata.pageIndex,
          tileIndex: metadata.tileIndex,
          widthPx: metadata.widthPx,
          heightPx: metadata.heightPx,
          channels: metadata.channels,
          bitsPerSample: metadata.bitsPerSample,
          dpi: metadata.dpi,
          totalTiles: metadata.totalTiles,
          data: buffer.toString('base64'),
        });
      });

      stream.on('stream:complete', (info) => {
        log.info('Raster stream complete', { jobId: info.jobId, tiles: info.totalTiles });
        call.end();
      });

      stream.start();
      call.on('cancelled', () => stream.stop());
      call.on('close', () => stream.stop());
    },
  });

  await new Promise<void>((res, rej) => { server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (err) => { if (err) { rej(err); return; } log.info('DeviceSync listening', { port:PORT }); res(); }); });

  const healthPort = PORT + 1000;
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

  const shutdown = async () => { await tcpServer.stop(); await new Promise<void>(r => server.tryShutdown(()=>r())); process.exit(0); };
  process.on('uncaughtException', (err) => {
    log.error('Uncaught exception', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    log.error('Unhandled rejection', new Error(String(reason)));
    process.exit(1);
  });
  process.on('SIGTERM', ()=>void shutdown()); process.on('SIGINT', ()=>void shutdown());
  log.info('DeviceSync ready', { devices: registry.list().length, drivers: driverManager.list() });
}
main().catch((e: unknown) => { log.error('DeviceSync fatal', e instanceof Error ? e : new Error(String(e))); process.exit(1); });
