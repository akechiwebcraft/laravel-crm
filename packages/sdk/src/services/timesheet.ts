/**
 * Timesheet Service client — time entries (for calendar/week/month grids),
 * weekly timesheets (cards) with a submit→approve/reject workflow, period
 * summaries, and backdated-entry requests. Maps to the gateway `timesheet`
 * upstream (`/timesheets`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  BackdatedRequestInput,
  LogTimeFromTaskInput,
  Timesheet,
  TimesheetEntry,
  TimesheetQuery,
  TimesheetSummary,
} from './models';
import { buildQuery } from './query';

export class TimesheetService {
  constructor(private readonly client: ApiClient) {}

  /** Raw time entries in a date range — feeds the calendar / week / month views. */
  entries(query: TimesheetQuery): Promise<ApiResponse<TimesheetEntry[]>> {
    return this.client.get<TimesheetEntry[]>(`/timesheets/entries${buildQuery(query)}`);
  }

  /** Weekly timesheets (the cards), filterable by status / owner. */
  list(query?: TimesheetQuery): Promise<ApiResponse<{ items: Timesheet[] }>> {
    return this.client.get<{ items: Timesheet[] }>(`/timesheets${buildQuery(query)}`);
  }

  get(id: string): Promise<ApiResponse<Timesheet>> {
    return this.client.get<Timesheet>(`/timesheets/${encodeURIComponent(id)}`);
  }

  summary(query?: TimesheetQuery): Promise<ApiResponse<TimesheetSummary>> {
    return this.client.get<TimesheetSummary>(`/timesheets/summary${buildQuery(query)}`);
  }

  // ── Workflow ──
  submit(id: string): Promise<ApiResponse<Timesheet>> {
    return this.client.post<Timesheet>(`/timesheets/${encodeURIComponent(id)}/submit`);
  }

  approve(id: string, note?: string): Promise<ApiResponse<Timesheet>> {
    return this.client.post<Timesheet>(`/timesheets/${encodeURIComponent(id)}/approve`, { note });
  }

  reject(id: string, note?: string): Promise<ApiResponse<Timesheet>> {
    return this.client.post<Timesheet>(`/timesheets/${encodeURIComponent(id)}/reject`, { note });
  }

  addComment(id: string, body: string): Promise<ApiResponse<Timesheet>> {
    return this.client.post<Timesheet>(`/timesheets/${encodeURIComponent(id)}/comments`, { body });
  }

  /** Request permission to log time against a past, locked period. */
  requestBackdated(body: BackdatedRequestInput): Promise<ApiResponse<{ id: string }>> {
    return this.client.post<{ id: string }>('/timesheets/backdated-requests', body);
  }

  /** Doc 30 — "Log time" from a task's Time panel / board card menu; finds or creates the caller's week timesheet. */
  logTimeFromTask(body: LogTimeFromTaskInput): Promise<ApiResponse<TimesheetEntry>> {
    return this.client.post<TimesheetEntry>('/timesheets/entries/from-task', body);
  }
}
