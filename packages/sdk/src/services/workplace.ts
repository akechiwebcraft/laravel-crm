/**
 * Workplace Service client — assets, announcements, policies, expenses. Doc 29.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';

export interface Asset {
  id: string;
  tenantId: string;
  name: string;
  type: string;
  serialNumber: string | null;
  status: string;
  assignedTo: string | null;
  assignedAt: string | null;
  createdAt: string;
}

export interface Announcement {
  id: string;
  tenantId: string;
  title: string;
  body: string;
  publishedAt: string | null;
  expiresAt: string | null;
  acknowledgementsRequired: boolean;
  createdAt: string;
}

export class WorkplaceService {
  constructor(private readonly client: ApiClient) {}

  listAssets(query?: { page?: number; status?: string }): Promise<ApiResponse<{ items: Asset[]; pagination: unknown }>> {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    if (query?.status) params.set('status', query.status);
    const qs = params.toString();
    return this.client.get(`/workplace/assets${qs ? `?${qs}` : ''}`);
  }

  listAnnouncements(query?: { page?: number }): Promise<ApiResponse<{ items: Announcement[]; pagination: unknown }>> {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    const qs = params.toString();
    return this.client.get(`/workplace/announcements${qs ? `?${qs}` : ''}`);
  }

  acknowledgeAnnouncement(id: string): Promise<ApiResponse<{ acknowledged: boolean }>> {
    return this.client.post(`/workplace/announcements/${encodeURIComponent(id)}/acknowledge`, {});
  }
}
