/**
 * Sales Service client — the CRM pipeline: deals/opportunities (list/search/
 * filter/sort), the pipeline stages, revenue and forecast aggregates, and a
 * deal's members, activity, timeline and commercial governance (Step 17). Maps
 * to the gateway `sales` upstream (`/deals`, `/sales`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  BulkActionRequest,
  BulkOutcome,
  Deal,
  DealActivity,
  DealGovernance,
  DealListQuery,
  DealMember,
  DealTimelineEvent,
  ExportJobRef,
  PipelineStage,
  RevenuePoint,
  SalesForecastPoint,
} from './models';
import { buildQuery } from './query';

export class SalesService {
  constructor(private readonly client: ApiClient) {}

  /** Paginated, searchable, stage/status-filterable deal list. */
  list(query?: DealListQuery): Promise<ApiResponse<{ items: Deal[] }>> {
    return this.client.get<{ items: Deal[] }>(`/deals${buildQuery(query)}`);
  }

  get(id: string): Promise<ApiResponse<Deal>> {
    return this.client.get<Deal>(`/deals/${encodeURIComponent(id)}`);
  }

  /** Move a deal to a new pipeline stage (drag & drop on the board). */
  moveStage(id: string, stage: string): Promise<ApiResponse<Deal>> {
    return this.client.patch<Deal>(`/deals/${encodeURIComponent(id)}`, { stage });
  }

  /**
   * Reassign a deal. Takes the owner's user id, not just the display name —
   * `ownerName` alone leaves `ownerId` pointing at whoever created the deal.
   * Pass `null` to unassign.
   */
  assign(id: string, ownerId: string | null, ownerName?: string): Promise<ApiResponse<Deal>> {
    return this.client.patch<Deal>(`/deals/${encodeURIComponent(id)}`, { ownerId, ownerName });
  }

  /**
   * Bulk action over a page selection (`ids`) or a select-all-matching
   * `filter` the server re-resolves. `dryRun` returns only the matched count.
   */
  bulk(req: BulkActionRequest, dryRun?: boolean): Promise<ApiResponse<BulkOutcome>> {
    return this.client.post<BulkOutcome>(dryRun ? '/deals/bulk?dryRun=1' : '/deals/bulk', req);
  }

  /** CSV export of whatever the current filter matches (async job for large sets). */
  export(query?: DealListQuery): Promise<ApiResponse<ExportJobRef>> {
    return this.client.get<ExportJobRef>(`/deals/export${buildQuery(query)}`);
  }

  // ── Pipeline / aggregates ──
  pipeline(query?: DealListQuery): Promise<ApiResponse<PipelineStage[]>> {
    return this.client.get<PipelineStage[]>(`/sales/pipeline${buildQuery(query)}`);
  }

  forecast(query?: DealListQuery): Promise<ApiResponse<SalesForecastPoint[]>> {
    return this.client.get<SalesForecastPoint[]>(`/sales/forecast${buildQuery(query)}`);
  }

  revenue(query?: DealListQuery): Promise<ApiResponse<RevenuePoint[]>> {
    return this.client.get<RevenuePoint[]>(`/sales/revenue${buildQuery(query)}`);
  }

  // ── Deal sub-resources ──
  members(id: string): Promise<ApiResponse<DealMember[]>> {
    return this.client.get<DealMember[]>(`/deals/${encodeURIComponent(id)}/members`);
  }

  activity(id: string): Promise<ApiResponse<DealActivity[]>> {
    return this.client.get<DealActivity[]>(`/deals/${encodeURIComponent(id)}/activity`);
  }

  timeline(id: string): Promise<ApiResponse<DealTimelineEvent[]>> {
    return this.client.get<DealTimelineEvent[]>(`/deals/${encodeURIComponent(id)}/timeline`);
  }

  // ── Governance (Step 17) ──
  governance(id: string): Promise<ApiResponse<DealGovernance>> {
    return this.client.get<DealGovernance>(`/deals/${encodeURIComponent(id)}/governance`);
  }

  approveGovernance(id: string, approvalId: string, note?: string): Promise<ApiResponse<DealGovernance>> {
    return this.client.post<DealGovernance>(
      `/deals/${encodeURIComponent(id)}/governance/approvals/${encodeURIComponent(approvalId)}/approve`,
      { note },
    );
  }

  rejectGovernance(id: string, approvalId: string, note?: string): Promise<ApiResponse<DealGovernance>> {
    return this.client.post<DealGovernance>(
      `/deals/${encodeURIComponent(id)}/governance/approvals/${encodeURIComponent(approvalId)}/reject`,
      { note },
    );
  }
}
