# Titan JS/TS SDK — API Reference

## TitanClient

```ts
new TitanClient(config: TitanClientConfig)

interface TitanClientConfig {
  apiUrl: string;
  apiKey: string;
  timeout?: number; // default 30000ms
}
```

## Jobs API

```ts
titan.jobs.submit(params: SubmitJobParams): Promise<Job>
titan.jobs.get(jobId: string): Promise<Job>
titan.jobs.list(filter?: JobFilter): Promise<Job[]>
titan.jobs.cancel(jobId: string): Promise<void>
titan.jobs.watch(jobId: string, callback: (event: JobEvent) => void): Unsubscribe

interface SubmitJobParams {
  file: ReadableStream | Buffer;
  device: string;
  preset?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  metadata?: Record<string, string>;
}
```

## Devices API

```ts
titan.devices.list(): Promise<Device[]>
titan.devices.get(deviceId: string): Promise<Device>
titan.devices.watchStatus(deviceId: string, callback: (status: DeviceStatus) => void): Unsubscribe
```

## Color API

```ts
titan.color.listProfiles(): Promise<ColorProfile[]>
titan.color.createProfile(params: CreateProfileParams): Promise<ColorProfile>
titan.color.calibrate(deviceId: string): Promise<CalibrationResult>
```

## Webhooks

```ts
titan.webhooks.create(params: WebhookParams): Promise<Webhook>
titan.webhooks.list(): Promise<Webhook[]>
titan.webhooks.delete(webhookId: string): Promise<void>

interface WebhookParams {
  url: string;
  events: ('job.completed' | 'job.failed' | 'device.error')[];
  secret: string; // for HMAC signature verification
}
```

## Error Handling

```ts
import { TitanApiError } from '@titan-suite/sdk';

try {
  await titan.jobs.submit(params);
} catch (err) {
  if (err instanceof TitanApiError) {
    console.error(err.code, err.message, err.statusCode);
  }
}
```
