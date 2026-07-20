import express, { type Request, type Response } from 'express';
import cors from 'cors';
import { createLogger } from '@titan/common';
import { config } from './config/index.js';
import { jobsRouter } from './api/jobs.js';
import { devicesRouter } from './api/devices.js';
import { webhooksRouter } from './api/webhooks.js';

const log = createLogger('cloudsync');

async function main(): Promise<void> {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.use(jobsRouter);
  app.use(devicesRouter);
  app.use(webhooksRouter);

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'titan-cloudsync', timestamp: new Date().toISOString() });
  });

  const server = app.listen(config.PORT, () => {
    log.info('CloudSync listening', { port: config.PORT });
  });

  const shutdown = () => {
    log.info('Shutting down CloudSync');
    server.close(() => {
      log.info('CloudSync stopped');
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 5_000);
  };

  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception in cloudsync:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in cloudsync:', reason);
    process.exit(1);
  });

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((e: unknown) => {
  log.fatal('CloudSync failed to start', e instanceof Error ? e : new Error(String(e)));
  process.exit(1);
});
