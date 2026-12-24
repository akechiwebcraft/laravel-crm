/**
 * Capacity Service client — resource planning across the team: the per-person
 * allocation rows (resource calendar / heat map), the headline summary, the
 * bench (under-allocated people) and the demand-vs-capacity forecast. All
 * endpoints accept department/skill filters and a date range + granularity.
 * Maps to the gateway `capacity` upstream (`/capacity`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  BenchEntry,
  CapacityQuery,
  CapacityRow,
  CapacitySummary,
  ForecastPoint,
} from './models';
import { buildQuery } from './query';

export class CapacityService {
  constructor(private readonly client: ApiClient) {}

  /** Per-person allocation across the planning horizon (calendar / heat map). */
  rows(query?: CapacityQuery): Promise<ApiResponse<{ items: CapacityRow[] }>> {
    return this.client.get<{ items: CapacityRow[] }>(`/capacity${buildQuery(query)}`);
  }

  summary(query?: CapacityQuery): Promise<ApiResponse<CapacitySummary>> {
    return this.client.get<CapacitySummary>(`/capacity/summary${buildQuery(query)}`);
  }

  bench(query?: CapacityQuery): Promise<ApiResponse<BenchEntry[]>> {
    return this.client.get<BenchEntry[]>(`/capacity/bench${buildQuery(query)}`);
  }

  forecast(query?: CapacityQuery): Promise<ApiResponse<ForecastPoint[]>> {
    return this.client.get<ForecastPoint[]>(`/capacity/forecast${buildQuery(query)}`);
  }
}
