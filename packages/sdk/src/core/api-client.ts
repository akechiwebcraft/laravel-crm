/**
 * ApiClient — the high-level wrapper over the Axios Client. It exposes typed
 * verb helpers that return the API envelope, plus a transparent `proxy()` for
 * BFF passthrough. Service clients (identity, tenant, …) are built on top of
 * this, so they never touch axios directly.
 */
import type { AxiosInstance, AxiosRequestConfig } from 'axios';
import type { ApiResponse, Logger, SdkConfig } from './types';
import { createAxiosClient } from './axios-client';
import { createConsoleLogger } from './logger';
import { headersToObject } from './headers';
import { RefreshTokenHandler } from './refresh';
import type { RawResponse } from './errors';

export interface ProxyRequest {
  method: string;
  /** Path relative to the API base (e.g. `/notifications?pageSize=8`). */
  path: string;
  headers?: Record<string, string>;
  /** Raw request body (Buffer/ArrayBuffer/string), or undefined for GET/HEAD. */
  body?: ArrayBuffer | Buffer | string;
}

export class ApiClient {
  /** The underlying Axios instance — exposed for advanced/streaming needs. */
  readonly instance: AxiosInstance;
  readonly refresh: RefreshTokenHandler;
  readonly baseURL: string;
  private readonly logger: Logger;

  constructor(config: SdkConfig) {
    const client = createAxiosClient(config);
    this.instance = client.instance;
    this.refresh = client.refresh;
    this.baseURL = client.baseURL;
    this.logger = config.logger ?? createConsoleLogger('warn');
  }

  /** Issue a request and return the parsed API envelope (throws SdkError on failure). */
  async request<T>(config: AxiosRequestConfig): Promise<ApiResponse<T>> {
    const res = await this.instance.request<ApiResponse<T>>(config);
    return res.data;
  }

  get<T>(url: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    return this.request<T>({ ...config, method: 'get', url });
  }

  post<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    return this.request<T>({ ...config, method: 'post', url, data });
  }

  patch<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    return this.request<T>({ ...config, method: 'patch', url, data });
  }

  put<T>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    return this.request<T>({ ...config, method: 'put', url, data });
  }

  del<T>(url: string, config?: AxiosRequestConfig): Promise<ApiResponse<T>> {
    return this.request<T>({ ...config, method: 'delete', url });
  }

  /**
   * Transparent passthrough for a BFF proxy route. Relays any status (never
   * throws on HTTP errors) and returns the raw bytes + headers so the host can
   * reconstruct a Response. Performs a single refresh + replay on a 401.
   */
  async proxy(req: ProxyRequest): Promise<RawResponse> {
    const exec = () =>
      this.instance.request<ArrayBuffer>({
        method: req.method,
        url: req.path,
        data: req.body,
        headers: req.headers,
        responseType: 'arraybuffer',
        // Relay every status; the host forwards it to the browser verbatim.
        validateStatus: () => true,
      });

    let res = await exec();
    if (res.status === 401) {
      const refreshed = await this.refresh.refresh();
      if (refreshed) {
        this.logger.debug('proxy retrying after token refresh', { path: req.path });
        res = await exec();
      }
    }
    return { status: res.status, data: res.data, headers: headersToObject(res.headers) };
  }
}
