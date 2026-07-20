import express, { type Request, type Response } from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { createLogger } from '@titan/common';
import type { Job, Device } from '@titan/common';
import { generateMockJobs, generateMockDevices } from './mock-data.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createJobsRouter } from './routes/jobs.js';
import { createDevicesRouter } from './routes/devices.js';
import { createReportsRouter } from './routes/reports.js';

const log = createLogger('titan-webportal');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = parseInt(process.env['PORT'] ?? '3000', 10);
const JOB_COUNT = 87;
const DEVICE_COUNT = 10;

const jobs: Job[] = generateMockJobs(JOB_COUNT);
const devices: Device[] = generateMockDevices(DEVICE_COUNT);

log.info('Mock data generated', { jobs: jobs.length, devices: devices.length });

const getJobs = (): Job[] => jobs;
const getDevices = (): Device[] => devices;

const app = express();

app.use(cors());
app.use(express.json());

const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

app.use('/api/v1', createDashboardRouter(getJobs, getDevices));
app.use('/api/v1/jobs', createJobsRouter(getJobs));
app.use('/api/v1/devices', createDevicesRouter(getDevices));
app.use('/api/v1/reports', createReportsRouter(getJobs, getDevices));

app.get('*', (_req: Request, res: Response) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.listen(PORT, () => {
  log.info('Titan Web Portal started', { port: PORT, url: `http://localhost:${PORT}` });
});

process.on('uncaughtException', (err) => {
  console.error('[FATAL] Uncaught exception in webportal:', err);
  process.exit(1);
});
process.on('unhandledRejection', (reason) => {
  console.error('[FATAL] Unhandled rejection in webportal:', reason);
  process.exit(1);
});
