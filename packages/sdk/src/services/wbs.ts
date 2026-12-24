/**
 * WBS Service client — Work Breakdown Structure for project planning: the plan
 * itself (cost/hours rollup, approval state), its milestones, tasks (with
 * hours/cost/resources/dependencies), the dependency graph and the resource
 * roster. Maps to the gateway `wbs` upstream (`/wbs`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  Milestone,
  WbsDependency,
  WbsListQuery,
  WbsPlan,
  WbsResource,
  WbsTask,
} from './models';
import { buildQuery } from './query';

export class WbsService {
  constructor(private readonly client: ApiClient) {}

  /** WBS plans, optionally scoped to a project. */
  list(query?: WbsListQuery): Promise<ApiResponse<{ items: WbsPlan[] }>> {
    return this.client.get<{ items: WbsPlan[] }>(`/wbs${buildQuery(query)}`);
  }

  get(id: string): Promise<ApiResponse<WbsPlan>> {
    return this.client.get<WbsPlan>(`/wbs/${encodeURIComponent(id)}`);
  }

  // ── Plan contents ──
  milestones(id: string): Promise<ApiResponse<Milestone[]>> {
    return this.client.get<Milestone[]>(`/wbs/${encodeURIComponent(id)}/milestones`);
  }

  tasks(id: string): Promise<ApiResponse<WbsTask[]>> {
    return this.client.get<WbsTask[]>(`/wbs/${encodeURIComponent(id)}/tasks`);
  }

  dependencies(id: string): Promise<ApiResponse<WbsDependency[]>> {
    return this.client.get<WbsDependency[]>(`/wbs/${encodeURIComponent(id)}/dependencies`);
  }

  resources(id: string): Promise<ApiResponse<WbsResource[]>> {
    return this.client.get<WbsResource[]>(`/wbs/${encodeURIComponent(id)}/resources`);
  }

  // ── Planning workflow (submit → approve / reject) ──
  submit(id: string): Promise<ApiResponse<WbsPlan>> {
    return this.client.post<WbsPlan>(`/wbs/${encodeURIComponent(id)}/submit`);
  }

  approve(id: string, note?: string): Promise<ApiResponse<WbsPlan>> {
    return this.client.post<WbsPlan>(`/wbs/${encodeURIComponent(id)}/approve`, { note });
  }

  reject(id: string, note?: string): Promise<ApiResponse<WbsPlan>> {
    return this.client.post<WbsPlan>(`/wbs/${encodeURIComponent(id)}/reject`, { note });
  }
}
