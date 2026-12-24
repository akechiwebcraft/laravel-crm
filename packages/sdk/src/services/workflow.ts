/**
 * Workflow & approval engine client (doc 24) — maps to the gateway `workflow`
 * upstream (`/workflows/*`). Covers the designer (definition/version CRUD +
 * test-run), instance visibility (list/timeline/retry), and the unified
 * approvals inbox (`/workflows/approvals/*`) that re-points doc 13's `/actions`.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';

export type WorkflowTriggerType = 'EVENT' | 'SCHEDULE' | 'MANUAL';
export type WorkflowVersionStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type WorkflowInstanceStatus = 'RUNNING' | 'WAITING' | 'COMPLETED' | 'CANCELLED' | 'FAILED';

export interface WorkflowStepModel {
  id: string;
  type: 'condition' | 'approval' | 'action' | 'notify' | 'delay';
  name: string;
  config: Record<string, unknown>;
}

export interface WorkflowVersionModel {
  id: string;
  version: number;
  status: WorkflowVersionStatus;
  steps: WorkflowStepModel[];
  conditions?: Record<string, unknown> | null;
  createdAt: string;
}

export interface WorkflowDefinitionModel {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  entityType: string;
  triggerType: WorkflowTriggerType;
  triggerEvent?: string | null;
  triggerCron?: string | null;
  isSystem: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  versions?: WorkflowVersionModel[];
}

export interface WorkflowInstanceModel {
  id: string;
  definitionId: string;
  entityType: string;
  entityId: string;
  status: WorkflowInstanceStatus;
  currentStepId?: string | null;
  startedAt: string;
  completedAt?: string | null;
  definition?: { name: string; key: string };
}

export interface WorkflowTraceEntry {
  stepId: string;
  type: string;
  name: string;
  outcome: string;
  detail?: unknown;
}

export interface WorkflowTestRunResult {
  reachedEnd: boolean;
  trace: WorkflowTraceEntry[];
}

export interface CreateWorkflowInput {
  key: string;
  name: string;
  description?: string;
  entityType: string;
  triggerType: WorkflowTriggerType;
  triggerEvent?: string;
  triggerCron?: string;
}

export interface PendingApprovalItem {
  module: 'workflow';
  id: string;
  title: string;
  subtitle?: string;
  requestedBy?: string;
  requestedAt: string;
  href: string;
  approveUrl: string;
  rejectUrl: string;
  entityType: string;
  entityId: string;
  mode: string;
  escalated: boolean;
}

export class WorkflowService {
  constructor(private readonly client: ApiClient) {}

  list(entityType?: string): Promise<ApiResponse<{ items: WorkflowDefinitionModel[] }>> {
    return this.client.get<{ items: WorkflowDefinitionModel[] }>(
      `/workflows${entityType ? `?entityType=${encodeURIComponent(entityType)}` : ''}`,
    );
  }

  get(id: string): Promise<ApiResponse<WorkflowDefinitionModel>> {
    return this.client.get<WorkflowDefinitionModel>(`/workflows/${encodeURIComponent(id)}`);
  }

  create(input: CreateWorkflowInput): Promise<ApiResponse<WorkflowDefinitionModel>> {
    return this.client.post<WorkflowDefinitionModel>('/workflows', input);
  }

  update(id: string, input: Partial<CreateWorkflowInput> & { isActive?: boolean }): Promise<ApiResponse<WorkflowDefinitionModel>> {
    return this.client.patch<WorkflowDefinitionModel>(`/workflows/${encodeURIComponent(id)}`, input);
  }

  remove(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/workflows/${encodeURIComponent(id)}`);
  }

  createVersion(
    id: string,
    steps: WorkflowStepModel[],
    conditions?: Record<string, unknown>,
  ): Promise<ApiResponse<WorkflowVersionModel>> {
    return this.client.post<WorkflowVersionModel>(`/workflows/${encodeURIComponent(id)}/versions`, {
      steps,
      conditions,
    });
  }

  publishVersion(id: string, versionId: string): Promise<ApiResponse<WorkflowVersionModel>> {
    return this.client.post<WorkflowVersionModel>(
      `/workflows/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/publish`,
      {},
    );
  }

  testRun(
    id: string,
    versionId: string,
    payload: Record<string, unknown>,
  ): Promise<ApiResponse<WorkflowTestRunResult>> {
    return this.client.post<WorkflowTestRunResult>(
      `/workflows/${encodeURIComponent(id)}/versions/${encodeURIComponent(versionId)}/test-run`,
      { payload },
    );
  }

  listInstances(params: {
    entityType?: string;
    entityId?: string;
    status?: string;
    definitionId?: string;
  } = {}): Promise<ApiResponse<{ items: WorkflowInstanceModel[] }>> {
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) query.set(k, v);
    const qs = query.toString();
    return this.client.get<{ items: WorkflowInstanceModel[] }>(`/workflows/instances${qs ? `?${qs}` : ''}`);
  }

  instanceTimeline(id: string): Promise<ApiResponse<WorkflowInstanceModel & Record<string, unknown>>> {
    return this.client.get(`/workflows/instances/${encodeURIComponent(id)}/timeline`);
  }

  retryInstance(id: string): Promise<ApiResponse<WorkflowInstanceModel>> {
    return this.client.post<WorkflowInstanceModel>(`/workflows/instances/${encodeURIComponent(id)}/retry`, {});
  }

  // Unified approvals inbox (doc 13 seam).
  pendingApprovals(): Promise<ApiResponse<{ items: PendingApprovalItem[] }>> {
    return this.client.get<{ items: PendingApprovalItem[] }>('/workflows/approvals/pending');
  }

  approve(id: string, comment?: string): Promise<ApiResponse<{ status: string }>> {
    return this.client.post<{ status: string }>(`/workflows/approvals/${encodeURIComponent(id)}/approve`, { comment });
  }

  reject(id: string, comment?: string): Promise<ApiResponse<{ status: string }>> {
    return this.client.post<{ status: string }>(`/workflows/approvals/${encodeURIComponent(id)}/reject`, { comment });
  }

  reassign(id: string, toUserId: string, comment?: string): Promise<ApiResponse<{ status: string }>> {
    return this.client.post<{ status: string }>(`/workflows/approvals/${encodeURIComponent(id)}/reassign`, {
      toUserId,
      comment,
    });
  }
}
