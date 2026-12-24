/**
 * Performance Service client — goals, reviews. Doc 29.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';

export interface Goal {
  id: string;
  tenantId: string;
  employeeId: string;
  title: string;
  description: string | null;
  status: string;
  progress: number;
  dueDate: string | null;
  cycleId: string | null;
  createdAt: string;
}

export interface ReviewCycle {
  id: string;
  tenantId: string;
  name: string;
  type: string;
  status: string;
  startDate: string;
  endDate: string;
}

export interface Review {
  id: string;
  tenantId: string;
  cycleId: string;
  revieweeId: string;
  reviewerId: string;
  type: string;
  status: string;
  rating: number | null;
  submittedAt: string | null;
  createdAt: string;
}

export class PerformanceService {
  constructor(private readonly client: ApiClient) {}

  listGoals(query?: { employeeId?: string; cycleId?: string; page?: number; pageSize?: number }): Promise<ApiResponse<{ items: Goal[]; pagination: unknown }>> {
    const params = new URLSearchParams();
    if (query?.employeeId) params.set('employeeId', query.employeeId);
    if (query?.cycleId) params.set('cycleId', query.cycleId);
    if (query?.page) params.set('page', String(query.page));
    if (query?.pageSize) params.set('pageSize', String(query.pageSize));
    const qs = params.toString();
    return this.client.get(`/performance/goals${qs ? `?${qs}` : ''}`);
  }

  createGoal(data: { title: string; description?: string; dueDate?: string; cycleId?: string }): Promise<ApiResponse<Goal>> {
    return this.client.post('/performance/goals', data);
  }

  updateGoal(id: string, data: { progress?: number; status?: string }): Promise<ApiResponse<Goal>> {
    return this.client.patch(`/performance/goals/${encodeURIComponent(id)}`, data);
  }

  listCycles(): Promise<ApiResponse<{ items: ReviewCycle[] }>> {
    return this.client.get('/performance/cycles');
  }

  listReviews(query?: { cycleId?: string; page?: number }): Promise<ApiResponse<{ items: Review[]; pagination: unknown }>> {
    const params = new URLSearchParams();
    if (query?.cycleId) params.set('cycleId', query.cycleId);
    if (query?.page) params.set('page', String(query.page));
    const qs = params.toString();
    return this.client.get(`/performance/reviews${qs ? `?${qs}` : ''}`);
  }
}
