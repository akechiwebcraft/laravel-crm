/**
 * Project Request Service client — the internal-project intake + approval flow:
 * list/search/filter requests, read one, submit a new request, approve/reject,
 * and read a request's history. Maps to the gateway `project` upstream
 * (`/project-requests`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  ApprovalDecision,
  ProjectRequest,
  ProjectRequestEvent,
  ProjectRequestListQuery,
} from './models';
import { buildQuery } from './query';

export class ProjectRequestService {
  constructor(private readonly client: ApiClient) {}

  list(query?: ProjectRequestListQuery): Promise<ApiResponse<{ items: ProjectRequest[] }>> {
    return this.client.get<{ items: ProjectRequest[] }>(`/project-requests${buildQuery(query)}`);
  }

  get(id: string): Promise<ApiResponse<ProjectRequest>> {
    return this.client.get<ProjectRequest>(`/project-requests/${encodeURIComponent(id)}`);
  }

  create(body: Pick<ProjectRequest, 'title'> & Partial<ProjectRequest>): Promise<ApiResponse<ProjectRequest>> {
    return this.client.post<ProjectRequest>('/project-requests', body);
  }

  update(id: string, patch: Partial<ProjectRequest>): Promise<ApiResponse<ProjectRequest>> {
    return this.client.patch<ProjectRequest>(`/project-requests/${encodeURIComponent(id)}`, patch);
  }

  // ── Approval flow ──
  approve(id: string, decision: ApprovalDecision = {}): Promise<ApiResponse<ProjectRequest>> {
    return this.client.post<ProjectRequest>(`/project-requests/${encodeURIComponent(id)}/approve`, decision);
  }

  reject(id: string, decision: ApprovalDecision = {}): Promise<ApiResponse<ProjectRequest>> {
    return this.client.post<ProjectRequest>(`/project-requests/${encodeURIComponent(id)}/reject`, decision);
  }

  cancel(id: string, decision: ApprovalDecision = {}): Promise<ApiResponse<ProjectRequest>> {
    return this.client.post<ProjectRequest>(`/project-requests/${encodeURIComponent(id)}/cancel`, decision);
  }

  // ── History ──
  history(id: string): Promise<ApiResponse<ProjectRequestEvent[]>> {
    return this.client.get<ProjectRequestEvent[]>(`/project-requests/${encodeURIComponent(id)}/history`);
  }
}
