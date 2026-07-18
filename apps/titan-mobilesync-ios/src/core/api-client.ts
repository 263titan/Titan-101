import type { Job, Device, PaginatedResponse } from '@titan/common';
import { createLogger } from '@titan/common';

const log = createLogger('mobilesync:api-client');

interface ApiClientConfig {
  baseUrl: string;
  authToken: string;
}

interface JobFilters {
  status?: string;
  site?: string;
  type?: string;
  page?: number;
  pageSize?: number;
}

interface DateRange {
  from: string;
  to: string;
}

export class TitanApiClient {
  private readonly baseUrl: string;
  private readonly authToken: string;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, '');
    this.authToken = config.authToken;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.authToken}`,
      'Content-Type': 'application/json',
    };

    log.debug(`${method} ${url}`);

    const response = await fetch(url, {
      method,
      headers,
      body: body != null ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const errorBody = await response.json().catch(() => null);
      const message = (errorBody as { message?: string } | null)?.message ?? `HTTP ${response.status}`;
      log.error(`Request failed: ${method} ${url}`, new Error(message));
      throw new Error(message);
    }

    return response.json() as Promise<T>;
  }

  private buildQuery(params: Record<string, string | number | undefined>): string {
    const entries = Object.entries(params).filter(
      (entry): entry is [string, string | number] => entry[1] != null,
    );
    if (entries.length === 0) return '';
    const searchParams = new URLSearchParams(entries.map(([k, v]) => [k, String(v)]));
    return `?${searchParams.toString()}`;
  }

  async getJobs(filters?: JobFilters): Promise<PaginatedResponse<Job>> {
    const query = this.buildQuery({
      status: filters?.status,
      site: filters?.site,
      type: filters?.type,
      page: filters?.page,
      pageSize: filters?.pageSize,
    });
    return this.request<PaginatedResponse<Job>>('GET', `/api/v1/jobs${query}`);
  }

  async getJob(jobId: string): Promise<Job> {
    return this.request<Job>('GET', `/api/v1/jobs/${encodeURIComponent(jobId)}`);
  }

  async rerouteJob(jobId: string, deviceId: string): Promise<Job> {
    return this.request<Job>('PATCH', `/api/v1/jobs/${encodeURIComponent(jobId)}`, { deviceId });
  }

  async approveJob(jobId: string): Promise<Job> {
    return this.request<Job>('POST', `/api/v1/jobs/${encodeURIComponent(jobId)}/approve`);
  }

  async rejectJob(jobId: string): Promise<Job> {
    return this.request<Job>('POST', `/api/v1/jobs/${encodeURIComponent(jobId)}/reject`);
  }

  async getDevices(): Promise<Device[]> {
    return this.request<Device[]>('GET', '/api/v1/devices');
  }

  async getDeviceStatus(deviceId: string): Promise<Device> {
    return this.request<Device>('GET', `/api/v1/devices/${encodeURIComponent(deviceId)}/status`);
  }

  async getProductionReport(
    siteId?: string,
    dateRange?: DateRange,
  ): Promise<{ totalJobs: number; completionRate: number; inkCostCents: number; jobs: Job[] }> {
    const query = this.buildQuery({
      siteId,
      from: dateRange?.from,
      to: dateRange?.to,
    });
    return this.request('GET', `/api/v1/reports/production${query}`);
  }
}
