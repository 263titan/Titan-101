import express, { type Request, type Response, type Router } from 'express';
import { createLogger } from '@titan/common';
import type { Device } from '@titan/common';
import { authMiddleware } from '../auth/middleware.js';

const log = createLogger('cloudsync:devices');
const router: Router = express.Router();

const devices = new Map<string, Device>();

router.use(authMiddleware);

router.get('/api/v1/devices', (_req: Request, res: Response) => {
  const items = Array.from(devices.values());
  log.debug('Listed devices', { count: items.length });
  res.json({ items, total: items.length });
});

router.get('/api/v1/devices/:id/status', (req: Request, res: Response) => {
  const id = req.params['id'] as string;
  const device = devices.get(id);
  if (!device) {
    res.status(404).json({ code: 'NOT_FOUND', message: `Device '${id}' not found` });
    return;
  }
  res.json(device.status);
});

export { router as devicesRouter, devices };
