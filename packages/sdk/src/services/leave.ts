/**
 * Leave Service client — leave types, policies, balances, requests, holidays.
 * Doc 29 — HRMS track.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';

export interface LeaveType {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  isPaid: boolean;
  allowHalfDay: boolean;
  requiresApproval: boolean;
  color: string | null;
}

export interface LeaveBalance {
  id: string;
  employeeId: string;
  leaveTypeId: string;
  year: number;
  allocated: number;
  used: number;
  pending: number;
  carryForward: number;
  adjustment: number;
}

export interface LeaveRequest {
  id: string;
  tenantId: string;
  employeeId: string;
  leaveTypeId: string;
  startDate: string;
  endDate: string;
  days: number;
  halfDay: boolean;
  reason: string | null;
  status: string;
  approverId: string | null;
  approvedAt: string | null;
  leaveType?: LeaveType;
  createdAt: string;
}

export interface HolidayCalendar {
  id: string;
  tenantId: string;
  name: string;
  date: string;
  year: number;
  isOptional: boolean;
  locationId: string | null;
}

export class LeaveService {
  constructor(private readonly client: ApiClient) {}

  listTypes(query?: { page?: number; pageSize?: number }): Promise<ApiResponse<{ items: LeaveType[] }>> {
    return this.client.get(`/leave/types${query?.page ? `?page=${query.page}&pageSize=${query.pageSize ?? 25}` : ''}`);
  }

  listRequests(query?: { page?: number; pageSize?: number; status?: string; employeeId?: string }): Promise<ApiResponse<{ items: LeaveRequest[]; pagination: unknown }>> {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    if (query?.pageSize) params.set('pageSize', String(query.pageSize));
    if (query?.status) params.set('status', query.status);
    if (query?.employeeId) params.set('employeeId', query.employeeId);
    const qs = params.toString();
    return this.client.get(`/leave/requests${qs ? `?${qs}` : ''}`);
  }

  getRequest(id: string): Promise<ApiResponse<LeaveRequest>> {
    return this.client.get(`/leave/requests/${encodeURIComponent(id)}`);
  }

  createRequest(data: { leaveTypeId: string; startDate: string; endDate: string; days: number; reason?: string; halfDay?: boolean }): Promise<ApiResponse<LeaveRequest>> {
    return this.client.post('/leave/requests', data);
  }

  approveRequest(id: string, note?: string): Promise<ApiResponse<LeaveRequest>> {
    return this.client.post(`/leave/requests/${encodeURIComponent(id)}/approve`, { note });
  }

  rejectRequest(id: string, note?: string): Promise<ApiResponse<LeaveRequest>> {
    return this.client.post(`/leave/requests/${encodeURIComponent(id)}/reject`, { note });
  }

  cancelRequest(id: string): Promise<ApiResponse<LeaveRequest>> {
    return this.client.post(`/leave/requests/${encodeURIComponent(id)}/cancel`, {});
  }

  listBalances(employeeId?: string, year?: number): Promise<ApiResponse<{ items: LeaveBalance[] }>> {
    const params = new URLSearchParams();
    if (employeeId) params.set('employeeId', employeeId);
    if (year) params.set('year', String(year));
    const qs = params.toString();
    return this.client.get(`/leave/balances${qs ? `?${qs}` : ''}`);
  }

  /**
   * Grant or re-grant an employee's entitlement for one leave type and year.
   *
   * Until this landed nothing could create a `LeaveBalance` at all — `adjust`
   * updated a row by id and the request flow only ever updated existing rows —
   * so every balance list was empty and the entitlement check in the request
   * flow, wrapped in `if (balance)`, could never run.
   */
  upsertBalance(input: {
    employeeId: string;
    leaveTypeId: string;
    year: number;
    allocated: number;
    carryForward?: number;
  }): Promise<ApiResponse<LeaveBalance>> {
    return this.client.put('/leave/balances', input);
  }

  listHolidays(year?: number): Promise<ApiResponse<HolidayCalendar[]>> {
    return this.client.get(`/leave/holiday-calendars${year ? `?year=${year}` : ''}`);
  }

  pendingApprovals(): Promise<ApiResponse<{ items: LeaveRequest[] }>> {
    return this.client.get('/leave/requests/approvals/pending');
  }
}
