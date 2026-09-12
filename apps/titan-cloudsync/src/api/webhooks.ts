import express, { type Request, type Response, type Router } from 'express';
import { createLogger, generateId } from '@titan/common';
import { authMiddleware } from '../auth/middleware.js';

const log = createLogger('cloudsync:webhooks');
const router: Router = express.Router();

export interface Webhook {
  id: string;
  url: string;
  events: string[];
  createdAt: string;
}

const webhooks = new Map<string, Webhook>();

router.use(authMiddleware);

router.get('/api/v1/webhooks', (_req: Request, res: Response) => {
  const items = Array.from(webhooks.values());
  log.debug('Listed webhooks', { count: items.length });
  res.json({ items, total: items.length });
});

router.post('/api/v1/webhooks', (req: Request, res: Response) => {
  const { url, events } = req.body as { url?: string; events?: string[] };

  if (!url || !events || events.length === 0) {
    res.status(400).json({ code: 'VALIDATION_ERROR', message: 'url and events are required' });
    return;
  }

  const id = generateId();
  const webhook: Webhook = {
    id,
    url,
    events,
    createdAt: new Date().toISOString(),
  };

  webhooks.set(id, webhook);
  log.info('Webhook registered', { webhookId: id, url, events });
  res.status(201).json(webhook);
});

router.delete('/api/v1/webhooks/:id', (req: Request, res: Response) => {
  const id = req.params['id'] as string;
  if (!webhooks.has(id)) {
    res.status(404).json({ code: 'NOT_FOUND', message: `Webhook '${id}' not found` });
    return;
  }

  webhooks.delete(id);
  log.info('Webhook unregistered', { webhookId: id });
  res.status(204).end();
});

export { router as webhooksRouter, webhooks };
