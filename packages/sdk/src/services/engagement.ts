/**
 * Engagement Service client — project staffing: which employees are allocated
 * to a project, at what role / allocation % / billability, plus the engagement
 * change history. Maps to the gateway `project` upstream
 * (`/projects/:id/engagements`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type { Engagement, EngagementHistoryEvent, EngagementInput } from './models';

export class EngagementService {
  constructor(private readonly client: ApiClient) {}

  /** Everyone engaged on a project. */
  forProject(projectId: string): Promise<ApiResponse<Engagement[]>> {
    return this.client.get<Engagement[]>(`/projects/${encodeURIComponent(projectId)}/engagements`);
  }

  assign(projectId: string, body: EngagementInput): Promise<ApiResponse<Engagement>> {
    return this.client.post<Engagement>(`/projects/${encodeURIComponent(projectId)}/engagements`, body);
  }

  update(projectId: string, engagementId: string, patch: Partial<EngagementInput>): Promise<ApiResponse<Engagement>> {
    return this.client.patch<Engagement>(
      `/projects/${encodeURIComponent(projectId)}/engagements/${encodeURIComponent(engagementId)}`,
      patch,
    );
  }

  remove(projectId: string, engagementId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(
      `/projects/${encodeURIComponent(projectId)}/engagements/${encodeURIComponent(engagementId)}`,
    );
  }

  history(projectId: string): Promise<ApiResponse<EngagementHistoryEvent[]>> {
    return this.client.get<EngagementHistoryEvent[]>(
      `/projects/${encodeURIComponent(projectId)}/engagements/history`,
    );
  }
}
