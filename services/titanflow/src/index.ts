import * as grpc from '@grpc/grpc-js';
import http from 'http';
import { createLogger, SERVICE_PORTS, getHealthCheckPort } from '@titan/common';
import type { JobPriority } from '@titan/common';
import { JobQueue } from './queue/job-queue.js';
import { PipelineRegistry } from './pipelines/pipeline-registry.js';
import { RuleEngine } from './rules/rule-engine.js';
import { PipelineWorker } from './worker/pipeline-worker.js';
import { FluidCostSyncServer } from './sync/fluid-cost-sync-server.js';

const log = createLogger('titanflow');
const PORT = SERVICE_PORTS.TITANFLOW;

async function main(): Promise<void> {
  const queue = new JobQueue(process.env['TITANFLOW_DATA_DIR']);
  const registry = new PipelineRegistry();
  const ruleEngine = new RuleEngine();
  const server = new grpc.Server();

  const noopExecutor = async () => ({ success: false, error: 'No step executor registered' });
  const worker = new PipelineWorker(queue, registry, noopExecutor);
  const fluidCostSync = new FluidCostSyncServer();

  const mkMethod = (p: string) => ({
    path: p, requestStream: false, responseStream: false,
    requestSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
    requestDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
    responseSerialize: (r: unknown) => Buffer.from(JSON.stringify(r)),
    responseDeserialize: (b: Buffer) => JSON.parse(b.toString()) as unknown,
  });

  server.addService({ SubmitJob: mkMethod('/titan.flow.v1.TitanFlow/SubmitJob'), GetJobStatus: mkMethod('/titan.flow.v1.TitanFlow/GetJobStatus'), ListPipelines: mkMethod('/titan.flow.v1.TitanFlow/ListPipelines'), CancelJob: mkMethod('/titan.flow.v1.TitanFlow/CancelJob'), GetQueueStats: mkMethod('/titan.flow.v1.TitanFlow/GetQueueStats') } as unknown as grpc.ServiceDefinition, {
    SubmitJob: (call: grpc.ServerUnaryCall<{ pipelineId: string; assets: { filePath: string }[]; priority: string; metadata: Record<string, string> }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      try {
        const job = queue.enqueue({ pipelineId: call.request.pipelineId, assetPaths: (call.request.assets ?? []).map(a => a.filePath), priority: (call.request.priority ?? 'normal') as JobPriority, metadata: call.request.metadata ?? {} });
        const action = ruleEngine.evaluate(job);
        if (action) {
          const patch = ruleEngine.applyActions(job, action);
          if (patch.pipelineId) queue.cancel(job.id);
          Object.assign(job, patch);
          if (patch.pipelineId) {
            queue.cancel(job.id);
            queue.enqueue({ pipelineId: patch.pipelineId, assetPaths: job.assetPaths, priority: patch.priority ?? job.priority, metadata: job.metadata });
          }
        }
        cb(null, { jobId: job.id });
      } catch (e) { cb({ code: grpc.status.INTERNAL, message: String(e) }); }
    },
    GetJobStatus: (call: grpc.ServerUnaryCall<{ jobId: string }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      const job = queue.getById(call.request.jobId);
      if (!job) { cb({ code: grpc.status.NOT_FOUND, message: `Job '${call.request.jobId}' not found` }); return; }
      cb(null, { jobId: job.id, state: job.status.toUpperCase(), progress: job.progress, currentStep: job.currentStep, errorMessage: job.errorMessage ?? '', deviceId: job.deviceId ?? '' });
    },
    ListPipelines: (_: unknown, cb: grpc.sendUnaryData<unknown>) => {
      cb(null, { pipelines: registry.list().map(p => ({ pipelineId: p.id, name: p.name, steps: p.steps.map(s => s.name) })) });
    },
    CancelJob: (call: grpc.ServerUnaryCall<{ jobId: string }, unknown>, cb: grpc.sendUnaryData<unknown>) => {
      cb(null, { success: queue.cancel(call.request.jobId) });
    },
    GetQueueStats: (_: unknown, cb: grpc.sendUnaryData<unknown>) => { cb(null, queue.stats()); },
  });

  server.addService(fluidCostSync.createServiceDefinition(), fluidCostSync.getHandlers());

  await new Promise<void>((resolve, reject) => {
    server.bindAsync(`0.0.0.0:${PORT}`, grpc.ServerCredentials.createInsecure(), (err) => {
      if (err) { reject(err); return; }
      log.info('TitanFlow listening', { port: PORT });
      resolve();
    });
  });

  const healthPort = getHealthCheckPort(PORT);
  const healthServer = http.createServer((_req, res) => {
    if (_req.method === 'GET' && _req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'titanflow', timestamp: new Date().toISOString() }));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  healthServer.listen(healthPort, '0.0.0.0', () => {
    log.info('Health check endpoint listening', { port: healthPort });
  });

  fluidCostSync.on('fluid-cost', (event) => {
    log.info('Fluid cost event', { jobId: event.jobId, channel: event.channelName, cost: event.totalCost });
  });

  await worker.start();

  const shutdown = async () => {
    worker.stop();
    await new Promise<void>(r => server.tryShutdown(() => r()));
    queue.close();
    process.exit(0);
  };
  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception in titanflow:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in titanflow:', reason);
    process.exit(1);
  });
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT',  () => void shutdown());
  log.info('TitanFlow ready', { pipelines: registry.list().length, port: PORT });
}

main().catch((e: unknown) => { log.error('TitanFlow fatal', e instanceof Error ? e : new Error(String(e))); process.exit(1); });
