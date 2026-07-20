import express from 'express';
import type { Job, JobStatus, PaginatedResponse } from '@titan/common';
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

export function createJobsRouter(getJobs: () => Job[]): Router {
  router.get('/', (req: Request, res: Response) => {
    const page = Math.max(1, parseInt(req.query['page'] as string, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query['pageSize'] as string, 10) || 20));
    const status = req.query['status'] as JobStatus | undefined;
    const type = req.query['type'] as string | undefined;
    const dateFrom = req.query['dateFrom'] as string | undefined;
    const dateTo = req.query['dateTo'] as string | undefined;

    let filtered = getJobs();

    if (status) {
      filtered = filtered.filter((j) => j.status === status);
    }
    if (type) {
      filtered = filtered.filter((j) => j.type === type);
    }
    if (dateFrom) {
      const from = new Date(dateFrom).getTime();
      filtered = filtered.filter((j) => new Date(j.createdAt).getTime() >= from);
    }
    if (dateTo) {
      const to = new Date(dateTo).getTime();
      filtered = filtered.filter((j) => new Date(j.createdAt).getTime() <= to);
    }

    res.json(paginate(filtered, page, pageSize));
  });

  router.get('/:id', (req: Request, res: Response) => {
    const job = getJobs().find((j) => j.id === req.params['id']);
    if (!job) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Job not found', statusCode: 404 });
      return;
    }
    res.json(job);
  });

  return router;
}
