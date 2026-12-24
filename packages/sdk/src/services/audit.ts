/**
 * Audit Service client — immutable audit logs and login logs. Maps to the
 * gateway `audit` upstream (`/audit/logs`, `/audit/login-logs`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type { AuditHistoryEntry, AuditLog, ListQuery, LoginLog } from './models';
import { buildQuery } from './query';

export class AuditService {
  constructor(private readonly client: ApiClient) {}

  listLogs(query?: ListQuery): Promise<ApiResponse<{ items: AuditLog[] }>> {
    return this.client.get<{ items: AuditLog[] }>(`/audit/logs${buildQuery(query)}`);
  }

  getLog(id: string): Promise<ApiResponse<AuditLog>> {
    return this.client.get<AuditLog>(`/audit/logs/${encodeURIComponent(id)}`);
  }

  // ── Product analytics over the audit trail ────────────────────────────────
  // These are counts of *audited actions*, not page views. The scope (own
  // tenant vs. every tenant) is decided server-side from the caller's grants;
  // `tenantId` here is a filter a platform reader may apply, never a way to
  // widen access.

  analyticsSummary(query?: AnalyticsWindow): Promise<ApiResponse<AnalyticsSummary>> {
    return this.client.get<AnalyticsSummary>(`/audit/analytics/summary${buildQuery(query)}`);
  }

  analyticsActivity(
    query?: AnalyticsWindow & { interval?: 'day' | 'week' | 'month' },
  ): Promise<ApiResponse<AnalyticsActivity>> {
    return this.client.get<AnalyticsActivity>(`/audit/analytics/activity${buildQuery(query)}`);
  }

  analyticsModules(query?: AnalyticsWindow): Promise<ApiResponse<{ window: AnalyticsWindowResult; items: ModuleUsage[] }>> {
    return this.client.get<{ window: AnalyticsWindowResult; items: ModuleUsage[] }>(
      `/audit/analytics/modules${buildQuery(query)}`,
    );
  }

  analyticsTenants(
    query?: AnalyticsWindow & { limit?: number },
  ): Promise<ApiResponse<{ window: AnalyticsWindowResult; items: TenantUsage[] }>> {
    return this.client.get<{ window: AnalyticsWindowResult; items: TenantUsage[] }>(
      `/audit/analytics/tenants${buildQuery(query)}`,
    );
  }

  listLoginLogs(query?: ListQuery): Promise<ApiResponse<{ items: LoginLog[] }>> {
    return this.client.get<{ items: LoginLog[] }>(`/audit/login-logs${buildQuery(query)}`);
  }

  /**
   * Keyset-paginated audit browsing (doc 12) — pass `cursor` (from the
   * previous page's `meta.cursor.nextCursor`) and/or `limit` to switch the
   * endpoint into cursor mode; the response's `meta.cursor` carries the next
   * page's cursor. Constant-time per page at any depth, unlike `listLogs`.
   */
  listLogsCursor(query?: ListQuery): Promise<ApiResponse<{ items: AuditLog[] }>> {
    return this.client.get<{ items: AuditLog[] }>(
      `/audit/logs${buildQuery({ ...query, limit: query?.limit ?? 50 })}`,
    );
  }

  /** Keyset-paginated login history (doc 12) — see `listLogsCursor`. */
  listLoginLogsCursor(query?: ListQuery): Promise<ApiResponse<{ items: LoginLog[] }>> {
    return this.client.get<{ items: LoginLog[] }>(
      `/audit/login-logs${buildQuery({ ...query, limit: query?.limit ?? 50 })}`,
    );
  }

  // (doc 20) — a record's audited change history (newest first, with
  // field-level diffs), feeding the History tab + DiffViewer + restore flow.
  getEntityHistory(
    entityType: string,
    entityId: string,
    params?: { cursor?: string; limit?: number },
  ): Promise<ApiResponse<AuditHistoryEntry[]>> {
    return this.client.get<AuditHistoryEntry[]>(
      `/audit/entities/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/history${buildQuery(params)}`,
    );
  }

  // ── Doc 28 — Compliance ────────────────────────────────────────────────

  // Retention policies
  listRetentionPolicies(): Promise<ApiResponse<RetentionPolicy[]>> {
    return this.client.get<RetentionPolicy[]>('/compliance/retention-policies');
  }
  upsertRetentionPolicy(data: UpsertRetentionPolicyInput): Promise<ApiResponse<RetentionPolicy>> {
    return this.client.put<RetentionPolicy>('/compliance/retention-policies', data);
  }
  retentionDryRun(): Promise<ApiResponse<RetentionDryRunResult[]>> {
    return this.client.post<RetentionDryRunResult[]>('/compliance/retention/dry-run', {});
  }

  // Legal holds
  listLegalHolds(): Promise<ApiResponse<LegalHold[]>> {
    return this.client.get<LegalHold[]>('/compliance/legal-holds');
  }
  createLegalHold(data: CreateLegalHoldInput): Promise<ApiResponse<LegalHold>> {
    return this.client.post<LegalHold>('/compliance/legal-holds', data);
  }
  releaseLegalHold(id: string): Promise<ApiResponse<LegalHold>> {
    return this.client.del<LegalHold>(`/compliance/legal-holds/${encodeURIComponent(id)}`);
  }

  // DSR requests
  listDsrRequests(status?: string): Promise<ApiResponse<DsrRequest[]>> {
    return this.client.get<DsrRequest[]>(`/compliance/dsr${status ? `?status=${encodeURIComponent(status)}` : ''}`);
  }
  getDsrRequest(id: string): Promise<ApiResponse<DsrRequest>> {
    return this.client.get<DsrRequest>(`/compliance/dsr/${encodeURIComponent(id)}`);
  }
  createDsrRequest(data: CreateDsrInput): Promise<ApiResponse<DsrRequest>> {
    return this.client.post<DsrRequest>('/compliance/dsr', data);
  }
  processDsrRequest(id: string): Promise<ApiResponse<{ started: boolean; stepCount: number }>> {
    return this.client.post<{ started: boolean; stepCount: number }>(`/compliance/dsr/${encodeURIComponent(id)}/process`, {});
  }
  rejectDsrRequest(id: string, reason: string): Promise<ApiResponse<DsrRequest>> {
    return this.client.post<DsrRequest>(`/compliance/dsr/${encodeURIComponent(id)}/reject`, { reason });
  }

  // Access reviews
  listAccessReviews(): Promise<ApiResponse<AccessReview[]>> {
    return this.client.get<AccessReview[]>('/compliance/access-reviews');
  }
  createAccessReview(period: string): Promise<ApiResponse<AccessReview>> {
    return this.client.post<AccessReview>('/compliance/access-reviews', { period });
  }
  submitAttestation(reviewId: string, data: AttestInput): Promise<ApiResponse<Attestation>> {
    return this.client.post<Attestation>(`/compliance/access-reviews/${encodeURIComponent(reviewId)}/attest`, data);
  }
  completeAccessReview(reviewId: string): Promise<ApiResponse<AccessReview>> {
    return this.client.post<AccessReview>(`/compliance/access-reviews/${encodeURIComponent(reviewId)}/complete`, {});
  }

  // Audit integrity
  verifyHashChain(from?: string, to?: string): Promise<ApiResponse<HashChainVerifyResult>> {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString();
    return this.client.get<HashChainVerifyResult>(`/compliance/audit/verify${qs ? `?${qs}` : ''}`);
  }
  buildHashChain(): Promise<ApiResponse<{ processed: number }>> {
    return this.client.post<{ processed: number }>('/compliance/audit/build-chain', {});
  }
  listCheckpoints(): Promise<ApiResponse<AuditCheckpoint[]>> {
    return this.client.get<AuditCheckpoint[]>('/compliance/audit/checkpoints');
  }
}

// ── Compliance SDK types ────────────────────────────────────────────────────

export interface RetentionPolicy {
  id: string;
  tenantId: string;
  dataClass: string;
  retentionDays: number;
  legalHoldOverride: boolean;
  anonymizeOnExpiry: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface UpsertRetentionPolicyInput {
  dataClass: string;
  retentionDays: number;
  legalHoldOverride?: boolean;
  anonymizeOnExpiry?: boolean;
}
export interface RetentionDryRunResult {
  dataClass: string;
  eligibleCount: number;
  blocked: boolean;
}
export interface LegalHold {
  id: string;
  tenantId: string;
  name: string;
  reason: string;
  scope: unknown | null;
  isActive: boolean;
  createdBy: string | null;
  expiresAt: string | null;
  createdAt: string;
}
export interface CreateLegalHoldInput {
  name: string;
  reason: string;
  scope?: { entityType?: string; entityIds?: string[] } | null;
  expiresAt?: string;
}
export interface DsrStep {
  id: string;
  requestId: string;
  service: string;
  status: string;
  error: string | null;
  completedAt: string | null;
}
export interface DsrRequest {
  id: string;
  tenantId: string;
  type: string;
  status: string;
  subjectEmail: string;
  subjectName: string | null;
  requestedAt: string;
  slaDeadline: string;
  completedAt: string | null;
  steps?: DsrStep[];
}
export interface CreateDsrInput {
  type: 'EXPORT' | 'ERASURE' | 'RECTIFICATION' | 'RESTRICTION' | 'PORTABILITY';
  subjectEmail: string;
  subjectName?: string;
}
export interface AccessReview {
  id: string;
  tenantId: string;
  period: string;
  status: string;
  reviewedBy: string | null;
  attestedAt: string | null;
  createdAt: string;
  attestations?: Attestation[];
}
export interface AttestInput {
  userId: string;
  decision: 'CONFIRM' | 'REVOKE';
  note?: string;
}
export interface Attestation {
  id: string;
  accessReviewId: string;
  userId: string;
  decision: string;
  note: string | null;
  attestedAt: string;
}
export interface HashChainVerifyResult {
  tenantId: string;
  from: string | null;
  to: string | null;
  checked: number;
  intact: boolean;
  firstTamperedId: string | null;
  lastHash: string;
}
export interface AuditCheckpoint {
  id: string;
  tenantId: string;
  date: string;
  lastHash: string;
  entryCount: number;
  createdAt: string;
}

// ── Analytics ───────────────────────────────────────────────────────────────

/**
 * A `type` rather than an `interface` on purpose: `buildQuery` takes
 * `ListQuery`, which carries an index signature, and only type aliases get an
 * implicit one. Declared as an interface this does not typecheck.
 */
export type AnalyticsWindow = {
  from?: string;
  to?: string;
  /** Filter to one tenant. Ignored unless the caller holds the platform key. */
  tenantId?: string;
};

export interface AnalyticsWindowResult {
  from: string;
  to: string;
}

export interface AnalyticsSummary {
  window: AnalyticsWindowResult;
  totalActions: number;
  activeUsers: number;
  activeTenants: number;
  modulesUsed: number;
  logins: { successful: number; failed: number; distinctUsers: number };
}

export interface AnalyticsActivity {
  window: AnalyticsWindowResult;
  interval: 'day' | 'week' | 'month';
  points: Array<{ bucket: string; actions: number; activeUsers: number }>;
}

export interface ModuleUsage {
  module: string;
  actions: number;
  activeUsers: number;
  tenants: number;
  writes: number;
}

export interface TenantUsage {
  tenantId: string;
  actions: number;
  activeUsers: number;
  modulesUsed: number;
  lastActionAt: string | null;
}
