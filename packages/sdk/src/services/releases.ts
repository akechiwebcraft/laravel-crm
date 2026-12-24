/**
 * Releases client — release management: releases, changelog entries and
 * environment deployments. Maps to the gateway `releases` upstream
 * (`/releases/*` and `/deployments/*`). PLATFORM domain (not tenant-scoped).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  Deployment,
  DeploymentInput,
  DeploymentListQuery,
  Release,
  ReleaseInput,
  ReleaseItem,
  ReleaseItemInput,
  ReleaseListQuery,
} from './models';
import { buildQuery } from './query';

export class ReleasesService {
  constructor(private readonly client: ApiClient) {}

  // ── Releases ──
  list(query?: ReleaseListQuery): Promise<ApiResponse<{ items: Release[] }>> {
    return this.client.get<{ items: Release[] }>(`/releases${buildQuery(query)}`);
  }

  get(id: string): Promise<ApiResponse<Release>> {
    return this.client.get<Release>(`/releases/${encodeURIComponent(id)}`);
  }

  create(input: ReleaseInput): Promise<ApiResponse<Release>> {
    return this.client.post<Release>('/releases', input);
  }

  update(id: string, input: Partial<ReleaseInput> & { status?: string }): Promise<ApiResponse<Release>> {
    return this.client.patch<Release>(`/releases/${encodeURIComponent(id)}`, input);
  }

  publish(id: string): Promise<ApiResponse<Release>> {
    return this.client.post<Release>(`/releases/${encodeURIComponent(id)}/publish`, {});
  }

  rollback(id: string): Promise<ApiResponse<Release>> {
    return this.client.post<Release>(`/releases/${encodeURIComponent(id)}/rollback`, {});
  }

  remove(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/releases/${encodeURIComponent(id)}`);
  }

  // ── Changelog items ──
  items(id: string): Promise<ApiResponse<ReleaseItem[]>> {
    return this.client.get<ReleaseItem[]>(`/releases/${encodeURIComponent(id)}/items`);
  }

  addItem(id: string, input: ReleaseItemInput): Promise<ApiResponse<ReleaseItem>> {
    return this.client.post<ReleaseItem>(`/releases/${encodeURIComponent(id)}/items`, input);
  }

  removeItem(id: string, itemId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/releases/${encodeURIComponent(id)}/items/${encodeURIComponent(itemId)}`);
  }

  // ── Deployments ──
  deployments(query?: DeploymentListQuery): Promise<ApiResponse<{ items: Deployment[] }>> {
    return this.client.get<{ items: Deployment[] }>(`/deployments${buildQuery(query)}`);
  }

  getDeployment(id: string): Promise<ApiResponse<Deployment>> {
    return this.client.get<Deployment>(`/deployments/${encodeURIComponent(id)}`);
  }

  recordDeployment(input: DeploymentInput): Promise<ApiResponse<Deployment>> {
    return this.client.post<Deployment>('/deployments', input);
  }

  updateDeployment(id: string, status: string, notes?: string): Promise<ApiResponse<Deployment>> {
    return this.client.patch<Deployment>(`/deployments/${encodeURIComponent(id)}`, { status, notes });
  }
}
