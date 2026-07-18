// ─────────────────────────────────────────────────────────────────────────────
// Titan REST Client
// Axios-based HTTP client with JWT auth injection, retry, and error handling.
// ─────────────────────────────────────────────────────────────────────────────
import axios, {
  type AxiosInstance, type AxiosRequestConfig,
  type AxiosResponse, type InternalAxiosRequestConfig,
} from 'axios';
import { createLogger } from '@titan/common';
import type { ApiError } from '@titan/common';

const log = createLogger('rest-client');

export interface RestClientConfig {
  baseUrl: string;
  timeoutMs?: number;
  getAccessToken?: () => string | null | undefined;
  onUnauthorized?: () => void;
}

export class RestClient {
  private readonly http: AxiosInstance;
  private readonly getToken: () => string | null | undefined;
  private readonly onUnauthorized: () => void;

  constructor(config: RestClientConfig) {
    this.getToken        = config.getAccessToken ?? (() => null);
    this.onUnauthorized  = config.onUnauthorized ?? (() => { /* noop */ });

    this.http = axios.create({
      baseURL: config.baseUrl,
      timeout: config.timeoutMs ?? 30_000,
      headers: {
        'Content-Type': 'application/json',
        'X-Titan-Client': 'desktop',
        'X-Titan-Version': process.env['npm_package_version'] ?? '0.1.0',
      },
    });

    // Attach auth header on every request
    this.http.interceptors.request.use((reqConfig: InternalAxiosRequestConfig) => {
      const token = this.getToken();
      if (token) {
        reqConfig.headers['Authorization'] = `Bearer ${token}`;
      }
      return reqConfig;
    });

    // Normalise errors
    this.http.interceptors.response.use(
      (res) => res,
      (error: unknown) => {
        if (axios.isAxiosError(error)) {
          if (error.response?.status === 401) {
            this.onUnauthorized();
          }
          const apiErr: ApiError = {
            code:       error.response?.data?.code    ?? 'NETWORK_ERROR',
            message:    error.response?.data?.message ?? error.message,
            statusCode: error.response?.status        ?? 0,
            errors:     error.response?.data?.errors,
          };
          const normalised = new Error(apiErr.message) as Error & { apiError: ApiError };
          normalised.apiError = apiErr;
          return Promise.reject(normalised);
        }
        return Promise.reject(error);
      },
    );
  }

  async get<T>(path: string, config?: AxiosRequestConfig): Promise<T> {
    log.debug('GET', { path });
    const res: AxiosResponse<T> = await this.http.get(path, config);
    return res.data;
  }

  async post<T>(path: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
    log.debug('POST', { path });
    const res: AxiosResponse<T> = await this.http.post(path, body, config);
    return res.data;
  }

  async put<T>(path: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
    log.debug('PUT', { path });
    const res: AxiosResponse<T> = await this.http.put(path, body, config);
    return res.data;
  }

  async patch<T>(path: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
    log.debug('PATCH', { path });
    const res: AxiosResponse<T> = await this.http.patch(path, body, config);
    return res.data;
  }

  async delete<T>(path: string, config?: AxiosRequestConfig): Promise<T> {
    log.debug('DELETE', { path });
    const res: AxiosResponse<T> = await this.http.delete(path, config);
    return res.data;
  }

  /** Upload a file with progress reporting */
  async upload<T>(
    path: string,
    file: Buffer,
    filename: string,
    contentType: string,
    onProgress?: (percent: number) => void,
  ): Promise<T> {
    const FormData = (await import('form-data')).default;
    const form = new FormData();
    form.append('file', file, { filename, contentType });

    const res: AxiosResponse<T> = await this.http.post(path, form, {
      headers: form.getHeaders(),
      onUploadProgress: (evt) => {
        if (onProgress && evt.total) {
          onProgress(Math.round((evt.loaded / evt.total) * 100));
        }
      },
    });
    return res.data;
  }
}
