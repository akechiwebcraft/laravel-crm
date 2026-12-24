/**
 * URL-building coverage for the seven service clients that had none.
 *
 * Doc 11 stood the SDK test suite up and left the package with a global 80%
 * line-coverage threshold. Docs 24, 25 and 29 then added workflow-, reporting-
 * and the five HRMS clients without specs, which put the package at 71% and
 * **left `@rocketcrm/sdk:test` failing on `main`** — the same drift as P0-32,
 * where those same services were missing from the CI image matrices and the
 * Helm chart. Three separate lists, one root cause.
 *
 * These follow the shape of `remaining-clients.spec.ts`: each client is a thin
 * one-line-per-method wrapper over ApiClient, so the thing worth asserting is
 * the URL it builds — a wrong path is a 404 no type-checker will catch.
 */
import type { ApiClient } from '../core/api-client';
import { TaskService } from './task';
import { AttendanceService } from './attendance';
import { LeaveService } from './leave';
import { PerformanceService } from './performance';
import { RecruitmentService } from './recruitment';
import { ReportingService } from './reporting';
import { WorkflowService } from './workflow';
import { WorkplaceService } from './workplace';

function fakeApiClient() {
  const ok = { success: true, message: 'ok', data: null, errors: [], meta: {} };
  return {
    get: jest.fn().mockResolvedValue(ok),
    post: jest.fn().mockResolvedValue(ok),
    patch: jest.fn().mockResolvedValue(ok),
    put: jest.fn().mockResolvedValue(ok),
    del: jest.fn().mockResolvedValue(ok),
    request: jest.fn(),
  };
}

describe('TaskService recurrence', () => {
  it('builds the recurrence routes', () => {
    const api = fakeApiClient();
    const svc = new TaskService(api as unknown as ApiClient);

    svc.setRecurrence('t1', { frequency: 'weekly', interval: 2 });
    expect(api.put).toHaveBeenCalledWith('/tasks/t1/recurrence', { frequency: 'weekly', interval: 2 });
    svc.clearRecurrence('t1');
    expect(api.del).toHaveBeenCalledWith('/tasks/t1/recurrence');
  });
});

describe('LeaveService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new LeaveService(api as unknown as ApiClient);

    svc.listTypes();
    expect(api.get).toHaveBeenCalledWith('/leave/types');
    svc.listTypes({ page: 2, pageSize: 50 });
    expect(api.get).toHaveBeenCalledWith('/leave/types?page=2&pageSize=50');

    svc.listRequests();
    expect(api.get).toHaveBeenCalledWith('/leave/requests');
    svc.listRequests({ page: 1, pageSize: 10, status: 'PENDING', employeeId: 'e1' });
    expect(api.get).toHaveBeenCalledWith(
      '/leave/requests?page=1&pageSize=10&status=PENDING&employeeId=e1',
    );

    svc.getRequest('r1');
    expect(api.get).toHaveBeenCalledWith('/leave/requests/r1');
    svc.createRequest({ leaveTypeId: 't1', startDate: '2026-04-01', endDate: '2026-04-02', days: 2 });
    expect(api.post).toHaveBeenCalledWith('/leave/requests', expect.objectContaining({ days: 2 }));
    svc.approveRequest('r1', 'ok');
    expect(api.post).toHaveBeenCalledWith('/leave/requests/r1/approve', { note: 'ok' });
    svc.rejectRequest('r1', 'no');
    expect(api.post).toHaveBeenCalledWith('/leave/requests/r1/reject', { note: 'no' });
    svc.cancelRequest('r1');
    expect(api.post).toHaveBeenCalledWith('/leave/requests/r1/cancel', {});

    svc.listBalances();
    expect(api.get).toHaveBeenCalledWith('/leave/balances');
    svc.listBalances('e1', 2026);
    expect(api.get).toHaveBeenCalledWith('/leave/balances?employeeId=e1&year=2026');
    svc.upsertBalance({ employeeId: 'e1', leaveTypeId: 'lt1', year: 2026, allocated: 20 });
    expect(api.put).toHaveBeenCalledWith('/leave/balances', {
      employeeId: 'e1',
      leaveTypeId: 'lt1',
      year: 2026,
      allocated: 20,
    });
    svc.listHolidays();
    expect(api.get).toHaveBeenCalledWith('/leave/holiday-calendars');
    svc.listHolidays(2026);
    expect(api.get).toHaveBeenCalledWith('/leave/holiday-calendars?year=2026');
    svc.pendingApprovals();
    expect(api.get).toHaveBeenCalledWith('/leave/requests/approvals/pending');
  });

  it('percent-encodes an id rather than splicing it in raw', () => {
    const api = fakeApiClient();
    new LeaveService(api as unknown as ApiClient).getRequest('a/b?c');
    expect(api.get).toHaveBeenCalledWith('/leave/requests/a%2Fb%3Fc');
  });
});

describe('AttendanceService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new AttendanceService(api as unknown as ApiClient);

    svc.list();
    expect(api.get).toHaveBeenCalledWith('/attendance/records');
    svc.list({ page: 3, pageSize: 20, employeeId: 'e1', from: '2026-01-01', to: '2026-01-31' });
    expect(api.get).toHaveBeenCalledWith(
      '/attendance/records?page=3&pageSize=20&employeeId=e1&from=2026-01-01&to=2026-01-31',
    );
    svc.checkIn({ notes: 'on site' });
    expect(api.post).toHaveBeenCalledWith('/attendance/records/check-in', { notes: 'on site' });
    svc.checkOut('a1');
    expect(api.post).toHaveBeenCalledWith('/attendance/records/a1/check-out', {});
    svc.listShifts();
    expect(api.get).toHaveBeenCalledWith('/attendance/shifts');
  });
});

describe('PerformanceService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new PerformanceService(api as unknown as ApiClient);

    svc.listGoals();
    expect(api.get).toHaveBeenCalledWith('/performance/goals');
    svc.listGoals({ employeeId: 'e1', cycleId: 'c1', page: 1, pageSize: 25 });
    expect(api.get).toHaveBeenCalledWith(
      '/performance/goals?employeeId=e1&cycleId=c1&page=1&pageSize=25',
    );
    svc.createGoal({ title: 'Ship it' });
    expect(api.post).toHaveBeenCalledWith('/performance/goals', { title: 'Ship it' });
    svc.updateGoal('g1', { progress: 50 });
    expect(api.patch).toHaveBeenCalledWith('/performance/goals/g1', { progress: 50 });
    svc.listCycles();
    expect(api.get).toHaveBeenCalledWith('/performance/cycles');
    svc.listReviews();
    expect(api.get).toHaveBeenCalledWith('/performance/reviews');
    svc.listReviews({ cycleId: 'c1', page: 2 });
    expect(api.get).toHaveBeenCalledWith('/performance/reviews?cycleId=c1&page=2');
  });
});

describe('RecruitmentService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new RecruitmentService(api as unknown as ApiClient);

    svc.listRequisitions();
    expect(api.get).toHaveBeenCalledWith('/recruitment/requisitions');
    svc.listRequisitions({ page: 1, pageSize: 10, status: 'OPEN' });
    expect(api.get).toHaveBeenCalledWith('/recruitment/requisitions?page=1&pageSize=10&status=OPEN');
    svc.createRequisition({ title: 'Engineer', openings: 2 });
    expect(api.post).toHaveBeenCalledWith('/recruitment/requisitions', { title: 'Engineer', openings: 2 });
    svc.listCandidates();
    expect(api.get).toHaveBeenCalledWith('/recruitment/candidates');
    svc.listCandidates({ requisitionId: 'r1', stage: 'SCREEN', page: 1 });
    expect(api.get).toHaveBeenCalledWith('/recruitment/candidates?requisitionId=r1&stage=SCREEN&page=1');
    svc.listInterviews();
    expect(api.get).toHaveBeenCalledWith('/recruitment/interviews');
    svc.listInterviews({ candidateId: 'c1', page: 1 });
    expect(api.get).toHaveBeenCalledWith('/recruitment/interviews?candidateId=c1&page=1');
  });
});

describe('WorkplaceService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new WorkplaceService(api as unknown as ApiClient);

    svc.listAssets();
    expect(api.get).toHaveBeenCalledWith('/workplace/assets');
    svc.listAssets({ page: 2, status: 'ASSIGNED' });
    expect(api.get).toHaveBeenCalledWith('/workplace/assets?page=2&status=ASSIGNED');
    svc.listAnnouncements();
    expect(api.get).toHaveBeenCalledWith('/workplace/announcements');
    svc.listAnnouncements({ page: 3 });
    expect(api.get).toHaveBeenCalledWith('/workplace/announcements?page=3');
    svc.acknowledgeAnnouncement('a1');
    expect(api.post).toHaveBeenCalledWith('/workplace/announcements/a1/acknowledge', {});
  });
});

describe('WorkflowService', () => {
  it('builds definition and version routes', () => {
    const api = fakeApiClient();
    const svc = new WorkflowService(api as unknown as ApiClient);

    svc.list();
    expect(api.get).toHaveBeenCalledWith('/workflows');
    svc.list('task');
    expect(api.get).toHaveBeenCalledWith('/workflows?entityType=task');
    svc.get('w1');
    expect(api.get).toHaveBeenCalledWith('/workflows/w1');
    svc.create({ name: 'Approve', entityType: 'task' } as never);
    expect(api.post).toHaveBeenCalledWith('/workflows', { name: 'Approve', entityType: 'task' });
    svc.update('w1', { isActive: false });
    expect(api.patch).toHaveBeenCalledWith('/workflows/w1', { isActive: false });
    svc.remove('w1');
    expect(api.del).toHaveBeenCalledWith('/workflows/w1');

    svc.createVersion('w1', [], { any: true });
    expect(api.post).toHaveBeenCalledWith('/workflows/w1/versions', { steps: [], conditions: { any: true } });
    svc.publishVersion('w1', 'v1');
    expect(api.post).toHaveBeenCalledWith('/workflows/w1/versions/v1/publish', {});
    svc.testRun('w1', 'v1', { taskId: 't1' });
    expect(api.post).toHaveBeenCalledWith('/workflows/w1/versions/v1/test-run', {
      payload: { taskId: 't1' },
    });
  });

  it('builds instance and approval routes', () => {
    const api = fakeApiClient();
    const svc = new WorkflowService(api as unknown as ApiClient);

    svc.listInstances();
    expect(api.get).toHaveBeenCalledWith('/workflows/instances');
    svc.listInstances({ entityType: 'task', status: 'RUNNING' });
    expect(api.get).toHaveBeenCalledWith('/workflows/instances?entityType=task&status=RUNNING');
    svc.instanceTimeline('i1');
    expect(api.get).toHaveBeenCalledWith('/workflows/instances/i1/timeline');
    svc.retryInstance('i1');
    expect(api.post).toHaveBeenCalledWith('/workflows/instances/i1/retry', {});

    svc.pendingApprovals();
    expect(api.get).toHaveBeenCalledWith('/workflows/approvals/pending');
    svc.approve('a1', 'lgtm');
    expect(api.post).toHaveBeenCalledWith('/workflows/approvals/a1/approve', { comment: 'lgtm' });
    svc.reject('a1');
    expect(api.post).toHaveBeenCalledWith('/workflows/approvals/a1/reject', { comment: undefined });
    svc.reassign('a1', 'u2', 'over to you');
    expect(api.post).toHaveBeenCalledWith('/workflows/approvals/a1/reassign', {
      toUserId: 'u2',
      comment: 'over to you',
    });
  });

  it('omits falsy instance filters rather than sending empty params', () => {
    const api = fakeApiClient();
    new WorkflowService(api as unknown as ApiClient).listInstances({ entityType: '', status: 'RUNNING' });
    expect(api.get).toHaveBeenCalledWith('/workflows/instances?status=RUNNING');
  });
});

describe('ReportingService', () => {
  it('builds dataset, report and run routes', () => {
    const api = fakeApiClient();
    const svc = new ReportingService(api as unknown as ApiClient);

    svc.listDatasets();
    expect(api.get).toHaveBeenCalledWith('/reporting/datasets');
    svc.listReports();
    expect(api.get).toHaveBeenCalledWith('/reporting/reports');
    svc.getReport('r1');
    expect(api.get).toHaveBeenCalledWith('/reporting/reports/r1');
    svc.createReport({ name: 'Pipeline' } as never);
    expect(api.post).toHaveBeenCalledWith('/reporting/reports', { name: 'Pipeline' });
    svc.updateReport('r1', { name: 'Pipeline v2' } as never);
    expect(api.patch).toHaveBeenCalledWith('/reporting/reports/r1', { name: 'Pipeline v2' });
    svc.deleteReport('r1');
    expect(api.del).toHaveBeenCalledWith('/reporting/reports/r1');
    svc.runReport('r1');
    expect(api.post).toHaveBeenCalledWith('/reporting/reports/r1/run', {});
    svc.previewReport({ datasetKey: 'deals' } as never);
    expect(api.post).toHaveBeenCalledWith('/reporting/reports/preview', { datasetKey: 'deals' });
    svc.listRuns('r1');
    expect(api.get).toHaveBeenCalledWith('/reporting/reports/r1/runs');
  });

  it('builds schedule and dashboard routes', () => {
    const api = fakeApiClient();
    const svc = new ReportingService(api as unknown as ApiClient);

    svc.listSchedules('r1');
    expect(api.get).toHaveBeenCalledWith('/reporting/reports/r1/schedules');
    svc.createSchedule('r1', { cadence: 'DAILY' } as never);
    expect(api.post).toHaveBeenCalledWith('/reporting/reports/r1/schedules', { cadence: 'DAILY' });
    svc.updateSchedule('r1', 's1', { hour: 7 } as never);
    expect(api.patch).toHaveBeenCalledWith('/reporting/reports/r1/schedules/s1', { hour: 7 });
    svc.deleteSchedule('r1', 's1');
    expect(api.del).toHaveBeenCalledWith('/reporting/reports/r1/schedules/s1');

    svc.listDashboards();
    expect(api.get).toHaveBeenCalledWith('/reporting/dashboards');
    svc.getDashboard('d1');
    expect(api.get).toHaveBeenCalledWith('/reporting/dashboards/d1');
    svc.createDashboard({ name: 'Ops' } as never);
    expect(api.post).toHaveBeenCalledWith('/reporting/dashboards', { name: 'Ops' });
    svc.updateDashboard('d1', { name: 'Ops v2' } as never);
    expect(api.patch).toHaveBeenCalledWith('/reporting/dashboards/d1', { name: 'Ops v2' });
    svc.deleteDashboard('d1');
    expect(api.del).toHaveBeenCalledWith('/reporting/dashboards/d1');
    svc.setWidgets('d1', [{ kind: 'chart' } as never]);
    expect(api.put).toHaveBeenCalledWith('/reporting/dashboards/d1/widgets', {
      widgets: [{ kind: 'chart' }],
    });
  });

  it('exposes a download URL without going through the client', () => {
    const api = fakeApiClient();
    const url = new ReportingService(api as unknown as ApiClient).exportUrl('r1');
    expect(url).toContain('/reporting/reports/r1');
    expect(api.get).not.toHaveBeenCalled();
  });
});
