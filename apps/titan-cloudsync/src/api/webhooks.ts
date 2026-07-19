import express from 'express';
import { createLogger, generateId } from '@titan/common';
import { authMiddleware } from '../auth/middleware.js';
import type { Router } from 'express';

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

router.get('/api/v1/webhooks', (_req, res) => {
  const items = Array.from(webhooks.values());
  log.debug('Listed webhooks', { count: items.length });
  res.json({ items, total: items.length });
});

router.post('/api/v1/webhooks', (req, res) => {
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

router.delete('/api/v1/webhooks/:id', (req, res) => {
  if (!webhooks.has(req.params['id'])) {
    res.status(404).json({ code: 'NOT_FOUND', message: `Webhook '${req.params['id']}' not found` });
    return;
  }

  webhooks.delete(req.params['id']);
  log.info('Webhook unregistered', { webhookId: req.params['id'] });
  res.status(204).end();
});

export { router as webhooksRouter, webhooks };
