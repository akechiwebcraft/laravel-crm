/**
 * Reporting & dashboards client (doc 25) — maps to the gateway `reporting`
 * upstream (`/reporting/*`). Covers datasets, report builder CRUD + run/export,
 * schedules, dashboards and widget layout.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';

// ── Types ────────────────────────────────────────────────────────────────────

export type ReportVisibility = 'PERSONAL' | 'TENANT';
export type ScheduleCadence = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type RunStatus = 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
export type WidgetType = 'STAT' | 'BAR' | 'LINE' | 'DONUT' | 'TABLE';

export interface DatasetColumn {
  key: string;
  label: string;
  type: 'string' | 'number' | 'money' | 'date';
  groupable?: boolean;
  aggregatable?: boolean;
}

export interface DatasetModel {
  key: string;
  label: string;
  permission: string;
  columns: DatasetColumn[];
}

export interface ReportFilter {
  field: string;
  op: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'contains' | 'in' | 'between' | 'is_null' | 'not_null';
  value?: unknown;
  values?: unknown[];
  from?: unknown;
  to?: unknown;
}

export interface ReportAggregate {
  fn: 'count' | 'sum' | 'avg' | 'min' | 'max';
  column?: string;
  alias?: string;
}

export interface ReportDefinition {
  columns: string[];
  filters?: ReportFilter[];
  groupBy?: string[];
  aggregates?: ReportAggregate[];
  sort?: { field: string; dir: 'asc' | 'desc' };
  limit?: number;
}

export interface ReportModel {
  id: string;
  tenantId: string;
  name: string;
  description?: string | null;
  dataset: string;
  definition: ReportDefinition;
  visibility: ReportVisibility;
  ownerId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReportRunModel {
  id: string;
  tenantId: string;
  reportId: string;
  status: RunStatus;
  rowCount?: number | null;
  error?: string | null;
  requestedBy?: string | null;
  startedAt: string;
  completedAt?: string | null;
}

export interface RunResult {
  columns: string[];
  rows: Record<string, unknown>[];
  rowCount: number;
  dataset: string;
  freshness: { lastIngestedAt: string | null; rowCount: number } | null;
}

export interface ScheduleModel {
  id: string;
  tenantId: string;
  reportId: string;
  cadence: ScheduleCadence;
  hour: number;
  recipients: string[];
  active: boolean;
  lastRunAt?: string | null;
  nextRunAt?: string | null;
  createdAt: string;
}

export interface DashboardWidgetModel {
  id: string;
  dashboardId: string;
  type: WidgetType;
  title: string;
  reportId?: string | null;
  config?: Record<string, unknown> | null;
  x: number;
  y: number;
  w: number;
  h: number;
  permission?: string | null;
  sortOrder: number;
}

export interface DashboardModel {
  id: string;
  tenantId: string;
  name: string;
  ownerId?: string | null;
  roleSlug?: string | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
  widgets: DashboardWidgetModel[];
}

// ── Input shapes ─────────────────────────────────────────────────────────────

export interface CreateReportInput {
  name: string;
  description?: string;
  dataset: string;
  definition: ReportDefinition;
  visibility?: ReportVisibility;
}

export interface UpdateReportInput {
  name?: string;
  description?: string;
  definition?: ReportDefinition;
  visibility?: ReportVisibility;
}

export interface AdhocRunInput {
  dataset: string;
  definition: ReportDefinition;
}

export interface CreateScheduleInput {
  cadence: ScheduleCadence;
  hour?: number;
  recipients: string[];
}

export interface UpdateScheduleInput {
  cadence?: ScheduleCadence;
  hour?: number;
  recipients?: string[];
  active?: boolean;
}

export interface CreateDashboardInput {
  name: string;
  isDefault?: boolean;
  roleSlug?: string;
}

export interface UpdateDashboardInput {
  name?: string;
  isDefault?: boolean;
  roleSlug?: string;
}

export interface WidgetInput {
  type: WidgetType;
  title: string;
  reportId?: string;
  config?: Record<string, unknown>;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  permission?: string;
  sortOrder?: number;
}

// ── Client ───────────────────────────────────────────────────────────────────

export class ReportingService {
  constructor(private readonly client: ApiClient) {}

  // Datasets
  listDatasets(): Promise<ApiResponse<{ items: DatasetModel[] }>> {
    return this.client.get('/reporting/datasets');
  }

  // Reports
  listReports(): Promise<ApiResponse<{ items: ReportModel[] }>> {
    return this.client.get('/reporting/reports');
  }

  getReport(id: string): Promise<ApiResponse<ReportModel>> {
    return this.client.get(`/reporting/reports/${id}`);
  }

  createReport(input: CreateReportInput): Promise<ApiResponse<ReportModel>> {
    return this.client.post('/reporting/reports', input);
  }

  updateReport(id: string, input: UpdateReportInput): Promise<ApiResponse<ReportModel>> {
    return this.client.patch(`/reporting/reports/${id}`, input);
  }

  deleteReport(id: string): Promise<ApiResponse<{ deleted: boolean }>> {
    return this.client.del(`/reporting/reports/${id}`);
  }

  runReport(id: string): Promise<ApiResponse<RunResult>> {
    return this.client.post(`/reporting/reports/${id}/run`, {});
  }

  previewReport(input: AdhocRunInput): Promise<ApiResponse<RunResult>> {
    return this.client.post('/reporting/reports/preview', input);
  }

  listRuns(reportId: string): Promise<ApiResponse<{ items: ReportRunModel[] }>> {
    return this.client.get(`/reporting/reports/${reportId}/runs`);
  }

  /** Returns the raw export URL — caller may open in a tab or use fetch(). */
  exportUrl(reportId: string): string {
    return `${this.client.baseURL}/reporting/reports/${reportId}/export`;
  }

  // Schedules
  listSchedules(reportId: string): Promise<ApiResponse<{ items: ScheduleModel[] }>> {
    return this.client.get(`/reporting/reports/${reportId}/schedules`);
  }

  createSchedule(reportId: string, input: CreateScheduleInput): Promise<ApiResponse<ScheduleModel>> {
    return this.client.post(`/reporting/reports/${reportId}/schedules`, input);
  }

  updateSchedule(reportId: string, scheduleId: string, input: UpdateScheduleInput): Promise<ApiResponse<ScheduleModel>> {
    return this.client.patch(`/reporting/reports/${reportId}/schedules/${scheduleId}`, input);
  }

  deleteSchedule(reportId: string, scheduleId: string): Promise<ApiResponse<{ deleted: boolean }>> {
    return this.client.del(`/reporting/reports/${reportId}/schedules/${scheduleId}`);
  }

  // Dashboards
  listDashboards(): Promise<ApiResponse<{ items: DashboardModel[] }>> {
    return this.client.get('/reporting/dashboards');
  }

  getDashboard(id: string): Promise<ApiResponse<DashboardModel>> {
    return this.client.get(`/reporting/dashboards/${id}`);
  }

  createDashboard(input: CreateDashboardInput): Promise<ApiResponse<DashboardModel>> {
    return this.client.post('/reporting/dashboards', input);
  }

  updateDashboard(id: string, input: UpdateDashboardInput): Promise<ApiResponse<DashboardModel>> {
    return this.client.patch(`/reporting/dashboards/${id}`, input);
  }

  deleteDashboard(id: string): Promise<ApiResponse<{ deleted: boolean }>> {
    return this.client.del(`/reporting/dashboards/${id}`);
  }

  setWidgets(id: string, widgets: WidgetInput[]): Promise<ApiResponse<DashboardModel>> {
    return this.client.put(`/reporting/dashboards/${id}/widgets`, { widgets });
  }
}
