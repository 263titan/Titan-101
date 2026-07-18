# CloudSync REST API Reference

Base URL: `https://api.titan-suite.com/v1`

All requests require `Authorization: Bearer <token>` header.

## Jobs

### Submit a Job
```
POST /jobs
Content-Type: multipart/form-data

file: <binary>
device: string
preset: string (optional)
priority: low | normal | high | urgent (optional)
```

### Get Job
```
GET /jobs/{jobId}
```

### List Jobs
```
GET /jobs?status=queued&device=printer-1&limit=20
```

### Cancel Job
```
DELETE /jobs/{jobId}
```

## Devices

### List Devices
```
GET /devices
```

### Get Device Status
```
GET /devices/{deviceId}/status
```

## Webhooks

### Register Webhook
```
POST /webhooks
{
  "url": "https://yourapp.com/titan-webhook",
  "events": ["job.completed", "job.failed"],
  "secret": "your-hmac-secret"
}
```

### Webhook Payload Example
```json
{
  "event": "job.completed",
  "timestamp": "2026-06-30T12:00:00Z",
  "data": {
    "jobId": "job_abc123",
    "deviceId": "printer-1",
    "duration_ms": 45230
  }
}
```

Signature verification: `X-Titan-Signature` header contains `sha256=<hmac>` computed over the raw request body using your webhook secret.

## Storefront Integrations

### Shopify Order Webhook Receiver
```
POST /integrations/shopify/orders
```
Configured automatically when connecting a Shopify store via CloudSync settings.

### WooCommerce Order Webhook Receiver
```
POST /integrations/woocommerce/orders
```

## Rate Limits

| Tier | Requests/min |
|---|---|
| Standard | 60 |
| Enterprise | 600 |

Rate limit headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`
