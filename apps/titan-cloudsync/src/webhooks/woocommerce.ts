import { createHmac } from 'crypto';
import { createLogger, generateId, now } from '@titan/common';
import type { Job } from '@titan/common';
import { config } from '../config/index.js';

const log = createLogger('cloudsync:woocommerce');

export interface WooCommerceOrderEvent {
  id: number;
  number: string;
  status: string;
  total: string;
  currency: string;
  billing: {
    first_name: string;
    last_name: string;
    email: string;
  };
  line_items: Array<{
    name: string;
    quantity: number;
    total: string;
    sku?: string;
  }>;
  date_created: string;
  date_modified: string;
}

export class WooCommerceWebhookHandler {
  verifySignature(body: string, signature: string): boolean {
    const hmac = createHmac('sha256', config.WEBHOOK_SECRET)
      .update(body, 'utf8')
      .digest('base64');
    return hmac === signature;
  }

  handleOrderCreated(payload: WooCommerceOrderEvent): Job {
    const ts = now();
    const job: Job = {
      id: generateId(),
      title: `WooCommerce Order #${payload.number}`,
      status: 'queued',
      type: 'print',
      priority: 'normal',
      assets: [],
      metadata: {
        woocommerce_order_id: String(payload.id),
        woocommerce_order_number: payload.number,
        customer_email: payload.billing.email,
        customer_name: `${payload.billing.first_name} ${payload.billing.last_name}`,
        total: payload.total,
        currency: payload.currency,
        order_status: payload.status,
      },
      createdAt: ts,
      updatedAt: ts,
    };

    log.info('WooCommerce order mapped to job', { orderId: payload.id, jobId: job.id, orderNumber: payload.number });
    return job;
  }

  handleOrderCompleted(payload: WooCommerceOrderEvent, job: Job): Job {
    const ts = now();
    const updated: Job = {
      ...job,
      status: 'completed',
      completedAt: ts,
      updatedAt: ts,
      metadata: {
        ...job.metadata,
        completed_at: payload.date_modified,
      },
    };

    log.info('WooCommerce order completed', { orderId: payload.id, jobId: job.id });
    return updated;
  }
}
