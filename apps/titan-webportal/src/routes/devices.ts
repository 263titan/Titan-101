import express from 'express';
import type { Device, PaginatedResponse } from '@titan/common';
import type { Request, Response, Router } from 'express';

const router = express.Router();

function paginate<T>(items: T[], page: number, pageSize: number): PaginatedResponse<T> {
  const total = items.length;
  const start = (page - 1) * pageSize;
  const end = start + pageSize;
  return {
    items: items.slice(start, end),
    total,
    page,
    pageSize,
    hasMore: end < total,
  };
}

export function createDevicesRouter(getDevices: () => Device[]): Router {
  router.get('/', (req: Request, res: Response) => {
    const page = Math.max(1, parseInt(req.query['page'] as string, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query['pageSize'] as string, 10) || 20));
    res.json(paginate(getDevices(), page, pageSize));
  });

  router.get('/:id', (req: Request, res: Response) => {
    const device = getDevices().find((d) => d.id === req.params['id']);
    if (!device) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Device not found', statusCode: 404 });
      return;
    }
    res.json(device);
  });

  return router;
}
