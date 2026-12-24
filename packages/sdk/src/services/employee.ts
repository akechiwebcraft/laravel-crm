/**
 * Employee Service client — the people directory and per-employee engagement:
 * list/search/filter, a single employee, and their projects, performance
 * reviews, feedback and timeline. The `departments`/`skills` endpoints feed the
 * directory filters. Maps to the gateway `employee` upstream (`/employees`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  BulkActionRequest,
  BulkOutcome,
  Employee,
  EmployeeFeedback,
  EmployeeListQuery,
  EmployeeProject,
  EmployeeTimelineEvent,
  ExportJobRef,
  MentionCandidate,
  PerformanceReview,
} from './models';
import { buildQuery } from './query';

export class EmployeeService {
  constructor(private readonly client: ApiClient) {}

  /** Paginated, searchable, department/skill-filterable employee directory. */
  list(query?: EmployeeListQuery): Promise<ApiResponse<{ items: Employee[] }>> {
    return this.client.get<{ items: Employee[] }>(`/employees${buildQuery(query)}`);
  }

  get(id: string): Promise<ApiResponse<Employee>> {
    return this.client.get<Employee>(`/employees/${encodeURIComponent(id)}`);
  }

  /**
   * Bulk action over a page selection (`ids`) or a select-all-matching
   * `filter` the server re-resolves. `dryRun` returns only the matched count.
   */
  bulk(req: BulkActionRequest, dryRun?: boolean): Promise<ApiResponse<BulkOutcome>> {
    return this.client.post<BulkOutcome>(dryRun ? '/employees/bulk?dryRun=1' : '/employees/bulk', req);
  }

  /** CSV export of whatever the current filter matches (async job for large sets). */
  export(query?: EmployeeListQuery): Promise<ApiResponse<ExportJobRef>> {
    return this.client.get<ExportJobRef>(`/employees/export${buildQuery(query)}`);
  }

  // ── Profile sub-resources ──
  projects(id: string): Promise<ApiResponse<EmployeeProject[]>> {
    return this.client.get<EmployeeProject[]>(`/employees/${encodeURIComponent(id)}/projects`);
  }

  performance(id: string): Promise<ApiResponse<PerformanceReview[]>> {
    return this.client.get<PerformanceReview[]>(`/employees/${encodeURIComponent(id)}/performance`);
  }

  feedback(id: string): Promise<ApiResponse<EmployeeFeedback[]>> {
    return this.client.get<EmployeeFeedback[]>(`/employees/${encodeURIComponent(id)}/feedback`);
  }

  timeline(id: string): Promise<ApiResponse<EmployeeTimelineEvent[]>> {
    return this.client.get<EmployeeTimelineEvent[]>(`/employees/${encodeURIComponent(id)}/timeline`);
  }

  // ── Filter facets ──
  departments(): Promise<ApiResponse<string[]>> {
    return this.client.get<string[]>('/employees/departments');
  }

  skills(): Promise<ApiResponse<string[]>> {
    return this.client.get<string[]>('/employees/skills');
  }

  // (doc 20) — trimmed candidate list for the @mention picker.
  searchMentionCandidates(q: string): Promise<ApiResponse<MentionCandidate[]>> {
    return this.client.get<MentionCandidate[]>(`/employees/mention-search${buildQuery({ q })}`);
  }
}
