/**
 * Payroll Service client — pay components, compensation, pay runs, payslips.
 *
 * Note on money: every `*Cents` field is an integer in minor units, matching
 * the platform rule. Nothing here converts currencies — a run pays in one
 * currency and reports whoever it had to skip.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';

export type PayFrequency = 'WEEKLY' | 'BIWEEKLY' | 'SEMIMONTHLY' | 'MONTHLY';
export type PayComponentType = 'EARNING' | 'DEDUCTION' | 'EMPLOYER_CONTRIBUTION';
export type CalculationMethod = 'FIXED_AMOUNT' | 'PERCENT_OF_BASE' | 'PER_HOUR';
export type PayrollRunStatus = 'DRAFT' | 'CALCULATED' | 'APPROVED' | 'PAID' | 'CANCELLED';
export type PayslipStatus = 'DRAFT' | 'ISSUED' | 'PAID';

export interface PayComponent {
  id: string;
  tenantId: string;
  key: string;
  name: string;
  description: string | null;
  type: PayComponentType;
  calculation: CalculationMethod;
  amountCents: number | null;
  percent: number | null;
  taxable: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeCompensation {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName: string | null;
  baseAnnualCents: number;
  hourlyRateCents: number | null;
  currency: string;
  payFrequency: PayFrequency;
  effectiveFrom: string;
  effectiveTo: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SkippedEmployee {
  employeeId: string;
  employeeName: string | null;
  reason: string;
}

export interface PayrollRun {
  id: string;
  tenantId: string;
  reference: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  frequency: PayFrequency;
  status: PayrollRunStatus;
  currency: string;
  employeeCount: number;
  grossCents: number;
  deductionsCents: number;
  netCents: number;
  employerCostCents: number;
  totalHours: number;
  skipped: SkippedEmployee[] | null;
  note: string | null;
  calculatedAt: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface PayslipLine {
  id: string;
  componentKey: string;
  componentName: string;
  type: PayComponentType;
  calculation: CalculationMethod;
  quantity: number | null;
  rateCents: number | null;
  percent: number | null;
  amountCents: number;
  sortOrder: number;
}

export interface Payslip {
  id: string;
  tenantId: string;
  runId: string;
  employeeId: string;
  employeeName: string | null;
  currency: string;
  baseAnnualCents: number;
  baseCents: number;
  hoursWorked: number;
  billableHours: number;
  grossCents: number;
  deductionsCents: number;
  netCents: number;
  employerCostCents: number;
  status: PayslipStatus;
  createdAt: string;
  lines?: PayslipLine[];
  run?: { reference: string; periodStart: string; periodEnd: string; payDate: string; currency?: string };
}

export interface PayrollRunDetail extends PayrollRun {
  payslips: Payslip[];
}

/** What `POST runs/:id/calculate` returns: the run plus what went wrong. */
export interface CalculatedRun extends PayrollRunDetail {
  warnings: string[];
  hoursUnavailable: boolean;
}

interface Paginated<T> {
  items: T[];
  pagination: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

export class PayrollService {
  constructor(private readonly client: ApiClient) {}

  // ── Components ──────────────────────────────────────────────────────────

  listComponents(query?: { type?: PayComponentType; activeOnly?: boolean }): Promise<ApiResponse<{ items: PayComponent[] }>> {
    const params = new URLSearchParams();
    if (query?.type) params.set('type', query.type);
    if (query?.activeOnly === false) params.set('activeOnly', 'false');
    const qs = params.toString();
    return this.client.get(`/payroll/components${qs ? `?${qs}` : ''}`);
  }

  getComponent(id: string): Promise<ApiResponse<PayComponent>> {
    return this.client.get(`/payroll/components/${encodeURIComponent(id)}`);
  }

  createComponent(body: Partial<PayComponent> & { key: string; name: string; type: PayComponentType; calculation: CalculationMethod }): Promise<ApiResponse<PayComponent>> {
    return this.client.post('/payroll/components', body);
  }

  updateComponent(id: string, body: Partial<PayComponent>): Promise<ApiResponse<PayComponent>> {
    return this.client.patch(`/payroll/components/${encodeURIComponent(id)}`, body);
  }

  deleteComponent(id: string): Promise<ApiResponse<{ deleted: boolean; deactivated: boolean; message: string }>> {
    return this.client.del(`/payroll/components/${encodeURIComponent(id)}`);
  }

  // ── Compensation ────────────────────────────────────────────────────────

  listCompensation(query?: { page?: number; pageSize?: number; employeeId?: string; currentOnly?: boolean }): Promise<ApiResponse<Paginated<EmployeeCompensation>>> {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    if (query?.pageSize) params.set('pageSize', String(query.pageSize));
    if (query?.employeeId) params.set('employeeId', query.employeeId);
    if (query?.currentOnly) params.set('currentOnly', 'true');
    const qs = params.toString();
    return this.client.get(`/payroll/compensation${qs ? `?${qs}` : ''}`);
  }

  getCompensation(id: string): Promise<ApiResponse<EmployeeCompensation>> {
    return this.client.get(`/payroll/compensation/${encodeURIComponent(id)}`);
  }

  createCompensation(body: { employeeId: string; baseAnnualCents: number; effectiveFrom: string } & Partial<EmployeeCompensation>): Promise<ApiResponse<EmployeeCompensation>> {
    return this.client.post('/payroll/compensation', body);
  }

  updateCompensation(id: string, body: Partial<EmployeeCompensation>): Promise<ApiResponse<EmployeeCompensation>> {
    return this.client.patch(`/payroll/compensation/${encodeURIComponent(id)}`, body);
  }

  deleteCompensation(id: string): Promise<ApiResponse<{ success: boolean }>> {
    return this.client.del(`/payroll/compensation/${encodeURIComponent(id)}`);
  }

  // ── Runs ────────────────────────────────────────────────────────────────

  listRuns(query?: { page?: number; pageSize?: number; status?: PayrollRunStatus }): Promise<ApiResponse<Paginated<PayrollRun>>> {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    if (query?.pageSize) params.set('pageSize', String(query.pageSize));
    if (query?.status) params.set('status', query.status);
    const qs = params.toString();
    return this.client.get(`/payroll/runs${qs ? `?${qs}` : ''}`);
  }

  getRun(id: string): Promise<ApiResponse<PayrollRunDetail>> {
    return this.client.get(`/payroll/runs/${encodeURIComponent(id)}`);
  }

  createRun(body: { reference: string; periodStart: string; periodEnd: string; payDate: string; frequency?: PayFrequency; currency?: string; note?: string }): Promise<ApiResponse<PayrollRun>> {
    return this.client.post('/payroll/runs', body);
  }

  updateRun(id: string, body: Partial<PayrollRun>): Promise<ApiResponse<PayrollRun>> {
    return this.client.patch(`/payroll/runs/${encodeURIComponent(id)}`, body);
  }

  calculateRun(id: string): Promise<ApiResponse<CalculatedRun>> {
    return this.client.post(`/payroll/runs/${encodeURIComponent(id)}/calculate`, {});
  }

  approveRun(id: string): Promise<ApiResponse<PayrollRun>> {
    return this.client.post(`/payroll/runs/${encodeURIComponent(id)}/approve`, {});
  }

  payRun(id: string): Promise<ApiResponse<PayrollRun>> {
    return this.client.post(`/payroll/runs/${encodeURIComponent(id)}/pay`, {});
  }

  cancelRun(id: string): Promise<ApiResponse<PayrollRun>> {
    return this.client.del(`/payroll/runs/${encodeURIComponent(id)}`);
  }

  // ── Payslips ────────────────────────────────────────────────────────────

  listPayslips(query?: { page?: number; pageSize?: number; employeeId?: string; runId?: string; status?: PayslipStatus }): Promise<ApiResponse<Paginated<Payslip>>> {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    if (query?.pageSize) params.set('pageSize', String(query.pageSize));
    if (query?.employeeId) params.set('employeeId', query.employeeId);
    if (query?.runId) params.set('runId', query.runId);
    if (query?.status) params.set('status', query.status);
    const qs = params.toString();
    return this.client.get(`/payroll/payslips${qs ? `?${qs}` : ''}`);
  }

  getPayslip(id: string): Promise<ApiResponse<Payslip>> {
    return this.client.get(`/payroll/payslips/${encodeURIComponent(id)}`);
  }

  /** The caller's own issued payslips. The server scopes this to the stamped user id. */
  listMyPayslips(query?: { page?: number; pageSize?: number }): Promise<ApiResponse<Paginated<Payslip>>> {
    const params = new URLSearchParams();
    if (query?.page) params.set('page', String(query.page));
    if (query?.pageSize) params.set('pageSize', String(query.pageSize));
    const qs = params.toString();
    return this.client.get(`/payroll/payslips/mine${qs ? `?${qs}` : ''}`);
  }

  getMyPayslip(id: string): Promise<ApiResponse<Payslip>> {
    return this.client.get(`/payroll/payslips/mine/${encodeURIComponent(id)}`);
  }
}
