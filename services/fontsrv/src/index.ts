import * as grpc from '@grpc/grpc-js';
import http from 'http';
import { createLogger, generateId, SERVICE_PORTS, getHealthCheckPort } from '@titan/common';
import { FontScanner } from './scanner/font-scanner.js';
import type { FontMetadata } from './scanner/font-scanner.js';
import { FontActivator } from './activation/font-activator.js';
import type { ActivationRecord } from './activation/font-activator.js';
import { FontAnalyzer } from './analysis/font-analyzer.js';
import { FontServer } from './network/font-server.js';

const log = createLogger('fontsrv');
const PORT = SERVICE_PORTS.FONTSRV;

async function main(): Promise<void> {
  const scanner = new FontScanner();
  const activator = new FontActivator();
  const analyzer = new FontAnalyzer();
  const fontServer = new FontServer();

  await scanner.scanSystemFonts();
  log.info('System fonts loaded', { fonts: scanner.getCount() });

  const server = new grpc.Server();
  const mkMethod = (p: string) => ({
    path: p, requestStream: false, responseStream: false,
    requestSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
    requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
    responseSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
    responseDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
  });

  server.addService({
    ScanFonts: mkMethod('/titan.fontsrv.v1.FontSrv/ScanFonts'),
    ActivateFont: mkMethod('/titan.fontsrv.v1.FontSrv/ActivateFont'),
    DeactivateFont: mkMethod('/titan.fontsrv.v1.FontSrv/DeactivateFont'),
    ListFonts: mkMethod('/titan.fontsrv.v1.FontSrv/ListFonts'),
    GetFontInfo: mkMethod('/titan.fontsrv.v1.FontSrv/GetFontInfo'),
    AnalyzeJobFonts: mkMethod('/titan.fontsrv.v1.FontSrv/AnalyzeJobFonts'),
    FindSubstitutes: mkMethod('/titan.fontsrv.v1.FontSrv/FindSubstitutes'),
  } as unknown as grpc.ServiceDefinition, {
    ScanFonts: async (call: grpc.ServerUnaryCall<{ dirPath: string }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const dirPath = call.request.dirPath;
        const fonts = dirPath ? await scanner.scanDirectory(dirPath) : await scanner.scanSystemFonts();
        cb(null, { fonts: fonts.map(serializeFont) });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        log.error('ScanFonts failed', new Error(msg));
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    ActivateFont: async (call: grpc.ServerUnaryCall<{ fontPath: string }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const record = await activator.activate(call.request.fontPath);
        const fontId = generateId();
        fontServer.addFont(fontId, call.request.fontPath);
        cb(null, { activationId: record.activationId, fontId, activatedAt: record.activatedAt });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        log.error('ActivateFont failed', new Error(msg));
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    DeactivateFont: async (call: grpc.ServerUnaryCall<{ activationId: string }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const success = await activator.deactivate(call.request.activationId);
        cb(null, { success });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        log.error('DeactivateFont failed', new Error(msg));
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    ListFonts: (_: unknown, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const active = activator.listActive();
        cb(null, { fonts: active.map(serializeActivation) });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    GetFontInfo: async (call: grpc.ServerUnaryCall<{ filePath: string }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const info = await scanner.getFontInfo(call.request.filePath);
        if (!info) {
          cb({ code: grpc.status.NOT_FOUND, message: `Font not found: ${call.request.filePath}` });
          return;
        }
        cb(null, serializeFont(info));
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    AnalyzeJobFonts: (call: grpc.ServerUnaryCall<{ jobFilePath: string }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const result = analyzer.analyzeJobFonts(call.request.jobFilePath);
        cb(null, result);
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },

    FindSubstitutes: (call: grpc.ServerUnaryCall<{ fontFamily: string }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const requested = call.request.fontFamily.toLowerCase();
        const allFonts = scanner.listAll();
        const matches = allFonts.filter(f => f.family.toLowerCase().includes(requested));
        cb(null, { substitutes: matches.map(serializeFont) });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        cb({ code: grpc.status.INTERNAL, message: msg });
      }
    },
  });

  await new Promise<void>((resolve, reject) => {
    server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (err) => {
      if (err) { reject(err); return; }
      log.info('FontSRV listening', { port: PORT });
      resolve();
    });
  });

  const healthPort = getHealthCheckPort(PORT);
  const healthServer = http.createServer((_req, res) => {
    if (_req.method === 'GET' && _req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'fontsrv', timestamp: new Date().toISOString() }));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  healthServer.listen(healthPort, '0.0.0.0', () => {
    log.info('Health check endpoint listening', { port: healthPort });
  });

  const fontServePort = PORT + 100;
  await fontServer.start(fontServePort);

  const shutdown = async () => {
    await fontServer.stop();
    await new Promise<void>(r => server.tryShutdown(() => r()));
    process.exit(0);
  };
  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception in fontsrv:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in fontsrv:', reason);
    process.exit(1);
  });
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT',  () => void shutdown());
  log.info('FontSRV ready', { port: PORT, fontServePort });
}

function serializeFont(f: FontMetadata) {
  return { family: f.family, style: f.style, weight: f.weight, format: f.format, filePath: f.filePath, checksum: f.checksum };
}

function serializeActivation(a: ActivationRecord) {
  return { activationId: a.activationId, fontPath: a.fontPath, activatedAt: a.activatedAt };
}

main().catch((e: unknown) => { console.error('FontSRV fatal:', e); process.exit(1); });
