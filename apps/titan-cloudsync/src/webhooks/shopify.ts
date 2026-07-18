import { createHmac } from 'crypto';
import { createLogger, generateId, now } from '@titan/common';
import type { Job } from '@titan/common';
import { config } from '../config/index.js';

const log = createLogger('cloudsync:shopify');

export interface ShopifyOrderEvent {
  id: string;
  orderNumber: number;
  email: string;
  totalPrice: string;
  currency: string;
  financialStatus: string;
  fulfillmentStatus: string | null;
  lineItems: Array<{
    title: string;
    quantity: number;
    price: string;
    sku?: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export class ShopifyWebhookHandler {
  verifySignature(body: string, signature: string): boolean {
    const hmac = createHmac('sha256', config.WEBHOOK_SECRET)
      .update(body, 'utf8')
      .digest('base64');
    return hmac === signature;
  }

  handleOrderCreate(payload: ShopifyOrderEvent): Job {
    const ts = now();
    const job: Job = {
      id: generateId(),
      title: `Shopify Order #${payload.orderNumber}`,
      status: 'queued',
      type: 'print',
      priority: 'normal',
      assets: [],
      metadata: {
        shopify_order_id: payload.id,
        shopify_order_number: String(payload.orderNumber),
        customer_email: payload.email,
        total_price: payload.totalPrice,
        currency: payload.currency,
        financial_status: payload.financialStatus,
      },
      createdAt: ts,
      updatedAt: ts,
    };

    log.info('Shopify order mapped to job', { orderId: payload.id, jobId: job.id, orderNumber: payload.orderNumber });
    return job;
  }

  handleOrderFulfilled(payload: ShopifyOrderEvent, job: Job): Job {
    const ts = now();
    const updated: Job = {
      ...job,
      status: 'completed',
      completedAt: ts,
      updatedAt: ts,
      metadata: {
        ...job.metadata,
        fulfilled_at: payload.updatedAt,
      },
    };

    log.info('Shopify order fulfilled', { orderId: payload.id, jobId: job.id });
    return updated;
  }
}
