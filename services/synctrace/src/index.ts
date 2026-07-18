// SyncTrace — Service entry point
import { SyncTraceServer } from './server/synctrace-server.js';
import { createLogger } from '@titan/common';

const log = createLogger('synctrace');

async function main(): Promise<void> {
  const server = new SyncTraceServer(process.env['SYNCTRACE_DATA_DIR']);

  process.on('SIGTERM', async () => {
    log.info('SIGTERM received, shutting down');
    await server.stop();
    process.exit(0);
  });
  process.on('SIGINT', async () => {
    log.info('SIGINT received, shutting down');
    await server.stop();
    process.exit(0);
  });

  await server.start();
  server.scheduleRetention();
  log.info('SyncTrace service running');

  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception in synctrace:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in synctrace:', reason);
    process.exit(1);
  });
}

main().catch((err: unknown) => {
  log.error('SyncTrace failed to start', err instanceof Error ? err : new Error(String(err)));
  process.exit(1);
});
