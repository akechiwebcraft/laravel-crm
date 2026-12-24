/**
 * Attendance Service client — check-in/out, shifts, regularizations. Doc 29.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';

export interface AttendanceRecord {
  id: string;
  tenantId: string;
  employeeId: string;
  date: string;
  checkIn: string | null;
  checkOut: string | null;
  shiftId: string | null;
  status: string;
  totalHours: number | null;
  notes: string | null;
  createdAt: string;
}

export interface Shift {
  id: string;
  tenantId: string;
  name: string;
  startTime: string;
  endTime: string;
  isDefault: boolean;
}

export class AttendanceService {
  constructor(private readonly client: ApiClient) {}

  list(query?: { page?: number; pageSize?: number; employeeId?: string; from?: string; to?: string }): Promise<ApiResponse<{ items: AttendanceRecord[]; pagination: unknown }>> {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    if (query?.pageSize) params.set('pageSize', String(query.pageSize));
    if (query?.employeeId) params.set('employeeId', query.employeeId);
    if (query?.from) params.set('from', query.from);
    if (query?.to) params.set('to', query.to);
    const qs = params.toString();
    return this.client.get(`/attendance/records${qs ? `?${qs}` : ''}`);
  }

  checkIn(data: { notes?: string }): Promise<ApiResponse<AttendanceRecord>> {
    return this.client.post('/attendance/records/check-in', data);
  }

  checkOut(id: string): Promise<ApiResponse<AttendanceRecord>> {
    return this.client.post(`/attendance/records/${encodeURIComponent(id)}/check-out`, {});
  }

  listShifts(): Promise<ApiResponse<{ items: Shift[] }>> {
    return this.client.get('/attendance/shifts');
  }
}
