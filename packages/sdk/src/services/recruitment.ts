/**
 * Recruitment Service client — requisitions, candidates, interviews. Doc 29.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';

export interface Requisition {
  id: string;
  tenantId: string;
  title: string;
  department: string | null;
  location: string | null;
  status: string;
  openings: number;
  hiringManagerId: string | null;
  createdAt: string;
}

export interface Candidate {
  id: string;
  tenantId: string;
  requisitionId: string;
  name: string;
  email: string | null;
  phone: string | null;
  stage: string;
  source: string | null;
  resumeUrl: string | null;
  createdAt: string;
}

export interface Interview {
  id: string;
  tenantId: string;
  candidateId: string;
  requisitionId: string;
  interviewerId: string;
  scheduledAt: string;
  type: string;
  status: string;
  feedback: string | null;
  rating: number | null;
  createdAt: string;
}

export class RecruitmentService {
  constructor(private readonly client: ApiClient) {}

  listRequisitions(query?: { page?: number; pageSize?: number; status?: string }): Promise<ApiResponse<{ items: Requisition[]; pagination: unknown }>> {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    if (query?.pageSize) params.set('pageSize', String(query.pageSize));
    if (query?.status) params.set('status', query.status);
    const qs = params.toString();
    return this.client.get(`/recruitment/requisitions${qs ? `?${qs}` : ''}`);
  }

  createRequisition(data: { title: string; department?: string; location?: string; openings?: number }): Promise<ApiResponse<Requisition>> {
    return this.client.post('/recruitment/requisitions', data);
  }

  listCandidates(query?: { requisitionId?: string; stage?: string; page?: number }): Promise<ApiResponse<{ items: Candidate[]; pagination: unknown }>> {
    const params = new URLSearchParams();
    if (query?.requisitionId) params.set('requisitionId', query.requisitionId);
    if (query?.stage) params.set('stage', query.stage);
    if (query?.page) params.set('page', String(query.page));
    const qs = params.toString();
    return this.client.get(`/recruitment/candidates${qs ? `?${qs}` : ''}`);
  }

  listInterviews(query?: { candidateId?: string; page?: number }): Promise<ApiResponse<{ items: Interview[] }>> {
    const params = new URLSearchParams();
    if (query?.candidateId) params.set('candidateId', query.candidateId);
    if (query?.page) params.set('page', String(query.page));
    const qs = params.toString();
    return this.client.get(`/recruitment/interviews${qs ? `?${qs}` : ''}`);
  }
}
