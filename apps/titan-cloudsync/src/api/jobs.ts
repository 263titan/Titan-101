import express, { type Request, type Response, type Router } from 'express';
import { createLogger, generateId, now } from '@titan/common';
import type { Job, JobStatus, JobType, JobPriority, PaginatedResponse } from '@titan/common';
import { authMiddleware, type AuthRequest } from '../auth/middleware.js';

const log = createLogger('cloudsync:jobs');
const router: Router = express.Router();

const jobs = new Map<string, Job>();

router.use(authMiddleware);

router.get('/api/v1/jobs', (req: Request, res: Response) => {
  const page = Math.max(1, Number.parseInt(req.query['page'] as string, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query['pageSize'] as string, 10) || 20));
  const statusFilter = req.query['status'] as JobStatus | undefined;
  const typeFilter = req.query['type'] as JobType | undefined;

  let filtered = Array.from(jobs.values());
  if (statusFilter) filtered = filtered.filter(j => j.status === statusFilter);
  if (typeFilter) filtered = filtered.filter(j => j.type === typeFilter);

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  const response: PaginatedResponse<Job> = {
    items,
    total,
    page,
    pageSize,
    hasMore: start + pageSize < total,
  };

  log.debug('Listed jobs', { page, pageSize, total });
  res.json(response);
});

router.get('/api/v1/jobs/:id', (req: Request, res: Response) => {
  const id = req.params['id'] as string;
  const job = jobs.get(id);
  if (!job) {
    res.status(404).json({ code: 'NOT_FOUND', message: `Job '${req.params['id']}' not found` });
    return;
  }
  res.json(job);
});

router.post('/api/v1/jobs', (req: AuthRequest, res: Response) => {
  const { title, type, priority, metadata } = req.body as {
    title?: string;
    type?: JobType;
    priority?: JobPriority;
    metadata?: Record<string, string>;
  };

  if (!title || !type) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'title and type are required' });
    return;
  }

  const id = generateId();
  const ts = now();
  const job: Job = {
    id,
    title,
    status: 'draft',
    type,
    priority: priority ?? 'normal',
    assets: [],
    metadata: metadata ?? {},
    createdAt: ts,
    updatedAt: ts,
  };

  jobs.set(id, job);
  log.info('Job created', { jobId: id, title, type });
  res.status(201).json(job);
});

router.delete('/api/v1/jobs/:id', (req: Request, res: Response) => {
  const id = req.params['id'] as string;
  const job = jobs.get(id);
  if (!job) {
    res.status(404).json({ code: 'NOT_FOUND', message: `Job '${id}' not found` });
    return;
  }

  jobs.delete(id);
  log.info('Job cancelled', { jobId: id });
  res.status(204).end();
});

export { router as jobsRouter };
