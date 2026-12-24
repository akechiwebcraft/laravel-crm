/**
 * Health Service client — platform health/monitoring for the Admin console.
 * Maps to the gateway's aggregated health endpoints (`/health`, which most
 * gateways expose, plus a per-service rollup at `/health/services`). Tolerant
 * callers fall back to an honest empty state when the endpoint isn't present.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type { PlatformHealth, ServiceHealth } from './models';

export class HealthService {
  constructor(private readonly client: ApiClient) {}

  /** Aggregated gateway health (liveness/readiness rollup). */
  gateway(): Promise<ApiResponse<PlatformHealth>> {
    return this.client.get<PlatformHealth>('/health');
  }

  /** Per-service health rollup behind the gateway. */
  services(): Promise<ApiResponse<ServiceHealth[]>> {
    return this.client.get<ServiceHealth[]>('/health/services');
  }
}
