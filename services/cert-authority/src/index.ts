import { CertAuthorityServer } from './server/cert-authority-server.js';
import { createLogger } from '@titan/common';
const log = createLogger('cert-authority');

async function main(): Promise<void> {
  const server = new CertAuthorityServer(process.env['CERT_AUTHORITY_DATA_DIR']);
  process.on('SIGTERM', async () => { await server.stop(); process.exit(0); });
  process.on('SIGINT',  async () => { await server.stop(); process.exit(0); });
  await server.start();
  log.info('CertAuthority service running');

  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Uncaught exception in cert-authority:', err);
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[FATAL] Unhandled rejection in cert-authority:', reason);
    process.exit(1);
  });
}

main().catch((e: unknown) => {
  console.error('CertAuthority failed to start:', e);
  process.exit(1);
});
