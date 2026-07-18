import { TitanDaemon } from './daemon/titan-daemon.js';
import { createLogger } from '@titan/common';
const log = createLogger('titandaemon');
async function main() {
  const d = new TitanDaemon();
  process.on('SIGTERM', async () => { await d.stop(); process.exit(0); });
  process.on('SIGINT',  async () => { await d.stop(); process.exit(0); });
  process.on('uncaughtException', (e) => log.error('Uncaught', e));
  await d.start();
}
main().catch((e: unknown) => { log.error('Daemon startup failed', e instanceof Error ? e : new Error(String(e))); process.exit(1); });
