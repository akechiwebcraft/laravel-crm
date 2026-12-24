/**
 * Platform Config client — feature flags and license management. Maps to the
 * gateway `featureFlags` upstream (`/platform/feature-flags`,
 * `/platform/licenses`). Flags are global with per-tenant overrides; licenses
 * are issued to customer tenants.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  FeatureFlag,
  FeatureFlagInput,
  FeatureFlagListQuery,
  FlagEvaluation,
  FlagOverride,
  License,
  LicenseInput,
  LicenseListQuery,
} from './models';
import { buildQuery } from './query';

export class PlatformService {
  constructor(private readonly client: ApiClient) {}

  // ── Feature flags ──
  listFlags(query?: FeatureFlagListQuery): Promise<ApiResponse<{ items: FeatureFlag[] }>> {
    return this.client.get<{ items: FeatureFlag[] }>(`/platform/feature-flags${buildQuery(query)}`);
  }

  getFlag(id: string): Promise<ApiResponse<FeatureFlag>> {
    return this.client.get<FeatureFlag>(`/platform/feature-flags/${encodeURIComponent(id)}`);
  }

  createFlag(input: FeatureFlagInput): Promise<ApiResponse<FeatureFlag>> {
    return this.client.post<FeatureFlag>('/platform/feature-flags', input);
  }

  updateFlag(id: string, input: Partial<FeatureFlagInput> & { status?: string }): Promise<ApiResponse<FeatureFlag>> {
    return this.client.patch<FeatureFlag>(`/platform/feature-flags/${encodeURIComponent(id)}`, input);
  }

  toggleFlag(id: string, enabled?: boolean): Promise<ApiResponse<FeatureFlag>> {
    return this.client.post<FeatureFlag>(`/platform/feature-flags/${encodeURIComponent(id)}/toggle`, { enabled });
  }

  archiveFlag(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/platform/feature-flags/${encodeURIComponent(id)}`);
  }

  evaluateFlag(key: string, tenantId?: string): Promise<ApiResponse<FlagEvaluation>> {
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
    return this.client.get<FlagEvaluation>(`/platform/feature-flags/evaluate/${encodeURIComponent(key)}${qs}`);
  }

  /** Doc 22 — resolve the full effective flag set for the session's tenant. */
  getEffectiveFlags(): Promise<ApiResponse<Record<string, boolean>>> {
    return this.client.get<Record<string, boolean>>('/platform/feature-flags/effective');
  }

  flagOverrides(id: string): Promise<ApiResponse<FlagOverride[]>> {
    return this.client.get<FlagOverride[]>(`/platform/feature-flags/${encodeURIComponent(id)}/overrides`);
  }

  setFlagOverride(id: string, tenantId: string, enabled: boolean): Promise<ApiResponse<FlagOverride>> {
    return this.client.put<FlagOverride>(`/platform/feature-flags/${encodeURIComponent(id)}/overrides`, {
      tenantId,
      enabled,
    });
  }

  removeFlagOverride(id: string, tenantId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(
      `/platform/feature-flags/${encodeURIComponent(id)}/overrides/${encodeURIComponent(tenantId)}`,
    );
  }

  // ── Licenses ──
  listLicenses(query?: LicenseListQuery): Promise<ApiResponse<{ items: License[] }>> {
    return this.client.get<{ items: License[] }>(`/platform/licenses${buildQuery(query)}`);
  }

  getLicense(id: string): Promise<ApiResponse<License>> {
    return this.client.get<License>(`/platform/licenses/${encodeURIComponent(id)}`);
  }

  createLicense(input: LicenseInput): Promise<ApiResponse<License>> {
    return this.client.post<License>('/platform/licenses', input);
  }

  updateLicense(id: string, input: Partial<LicenseInput> & { status?: string }): Promise<ApiResponse<License>> {
    return this.client.patch<License>(`/platform/licenses/${encodeURIComponent(id)}`, input);
  }

  revokeLicense(id: string, reason?: string): Promise<ApiResponse<License>> {
    return this.client.post<License>(`/platform/licenses/${encodeURIComponent(id)}/revoke`, { reason });
  }
}
