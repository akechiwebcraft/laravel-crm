/**
 * URL-building coverage for the rest of the SDK's service clients. Each is a
 * thin one-line-per-method wrapper over ApiClient (see url-building.spec.ts
 * for the deeper-asserted "5+" set doc 11 calls out by name); these specs
 * exist so the package's line-coverage threshold reflects the whole public
 * surface, not just a hand-picked sample, since every client here is exactly
 * as load-bearing to a caller as the ones already covered in depth.
 */
import type { ApiClient } from '../core/api-client';
import { ApiManagementService } from './api-management';
import { AssistantService } from './assistant';
import { AuditService } from './audit';
import { CapacityService } from './capacity';
import { EmployeeService } from './employee';
import { EngagementService } from './engagement';
import { HelpService } from './help';
import { KnowledgeBaseService } from './knowledge-base';
import { NotificationService } from './notification';
import { OpsService } from './ops';
import { MetadataService } from './metadata';
import { PlatformService } from './platform';
import { ProjectRequestService } from './project-request';
import { ProjectService } from './project';
import { ReleasesService } from './releases';
import { SalesService } from './sales';
import { SearchService } from './search';
import { TalentoryService } from './talentory';
import { TaskService } from './task';
import { TenantService } from './tenant';
import { WbsService } from './wbs';
import { CrmService } from './crm';
import { RbacService } from './rbac';
import { IdentityService } from './identity';
import { BillingService } from './billing';
import { TimesheetService } from './timesheet';

function fakeApiClient() {
  return {
    get: jest.fn().mockResolvedValue({ success: true, message: 'ok', data: null, errors: [], meta: {} }),
    post: jest.fn().mockResolvedValue({ success: true, message: 'ok', data: null, errors: [], meta: {} }),
    patch: jest.fn().mockResolvedValue({ success: true, message: 'ok', data: null, errors: [], meta: {} }),
    put: jest.fn().mockResolvedValue({ success: true, message: 'ok', data: null, errors: [], meta: {} }),
    del: jest.fn().mockResolvedValue({ success: true, message: 'ok', data: null, errors: [], meta: {} }),
    request: jest.fn(),
  };
}

describe('ApiManagementService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new ApiManagementService(api as unknown as ApiClient);
    svc.listClients();
    expect(api.get).toHaveBeenCalledWith('/api-management/clients');
    svc.getClient('c1');
    expect(api.get).toHaveBeenCalledWith('/api-management/clients/c1');
    svc.createClient({ name: 'App' } as never);
    expect(api.post).toHaveBeenCalledWith('/api-management/clients', { name: 'App' });
    svc.updateClient('c1', { name: 'App2' });
    expect(api.patch).toHaveBeenCalledWith('/api-management/clients/c1', { name: 'App2' });
    svc.suspendClient('c1');
    expect(api.post).toHaveBeenCalledWith('/api-management/clients/c1/suspend', {});
    svc.clientKeys('c1');
    expect(api.get).toHaveBeenCalledWith('/api-management/clients/c1/keys');
    svc.deleteClient('c1');
    expect(api.del).toHaveBeenCalledWith('/api-management/clients/c1');
    svc.listKeys();
    expect(api.get).toHaveBeenCalledWith('/api-management/keys');
    svc.getKey('k1');
    expect(api.get).toHaveBeenCalledWith('/api-management/keys/k1');
    svc.createKey({ name: 'key' } as never);
    expect(api.post).toHaveBeenCalledWith('/api-management/keys', { name: 'key' });
    svc.revokeKey('k1');
    expect(api.post).toHaveBeenCalledWith('/api-management/keys/k1/revoke', {});
    svc.rotateKey('k1');
    expect(api.post).toHaveBeenCalledWith('/api-management/keys/k1/rotate', {});
  });
});

describe('AssistantService', () => {
  it('builds chat and smartSearch', () => {
    const api = fakeApiClient();
    const svc = new AssistantService(api as unknown as ApiClient);
    svc.chat({ message: 'hi' } as never);
    expect(api.post).toHaveBeenCalledWith('/assistant/chat', { message: 'hi' });
    svc.smartSearch('leads this week');
    expect(api.post).toHaveBeenCalledWith('/assistant/search', { q: 'leads this week' });
  });
});

describe('AuditService', () => {
  it('builds logs and login-logs routes', () => {
    const api = fakeApiClient();
    const svc = new AuditService(api as unknown as ApiClient);
    svc.listLogs({ page: 1 });
    expect(api.get).toHaveBeenCalledWith('/audit/logs?page=1');
    svc.getLog('l1');
    expect(api.get).toHaveBeenCalledWith('/audit/logs/l1');
    svc.listLoginLogs();
    expect(api.get).toHaveBeenCalledWith('/audit/login-logs');
  });
});

describe('CapacityService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new CapacityService(api as unknown as ApiClient);
    svc.rows();
    expect(api.get).toHaveBeenCalledWith('/capacity');
    svc.summary();
    expect(api.get).toHaveBeenCalledWith('/capacity/summary');
    svc.bench();
    expect(api.get).toHaveBeenCalledWith('/capacity/bench');
    svc.forecast();
    expect(api.get).toHaveBeenCalledWith('/capacity/forecast');
  });
});

describe('EmployeeService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new EmployeeService(api as unknown as ApiClient);
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/employees');
    svc.get('e1');
    expect(api.get).toHaveBeenCalledWith('/employees/e1');
    svc.projects('e1');
    expect(api.get).toHaveBeenCalledWith('/employees/e1/projects');
    svc.performance('e1');
    expect(api.get).toHaveBeenCalledWith('/employees/e1/performance');
    svc.feedback('e1');
    expect(api.get).toHaveBeenCalledWith('/employees/e1/feedback');
    svc.timeline('e1');
    expect(api.get).toHaveBeenCalledWith('/employees/e1/timeline');
    svc.departments();
    expect(api.get).toHaveBeenCalledWith('/employees/departments');
    svc.skills();
    expect(api.get).toHaveBeenCalledWith('/employees/skills');
    svc.bulk({ action: 'change-department', ids: ['e1'], params: { department: 'Eng' } });
    expect(api.post).toHaveBeenCalledWith('/employees/bulk', {
      action: 'change-department',
      ids: ['e1'],
      params: { department: 'Eng' },
    });
    svc.bulk({ action: 'delete', ids: ['e1'] }, true);
    expect(api.post).toHaveBeenCalledWith('/employees/bulk?dryRun=1', { action: 'delete', ids: ['e1'] });
    svc.export({ department: 'Design' });
    expect(api.get).toHaveBeenCalledWith('/employees/export?department=Design');
  });
});

describe('EngagementService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new EngagementService(api as unknown as ApiClient);
    svc.forProject('p1');
    expect(api.get).toHaveBeenCalledWith('/projects/p1/engagements');
    svc.assign('p1', { employeeId: 'e1' } as never);
    expect(api.post).toHaveBeenCalledWith('/projects/p1/engagements', { employeeId: 'e1' });
    svc.update('p1', 'eng1', { allocationPct: 50 } as never);
    expect(api.patch).toHaveBeenCalledWith('/projects/p1/engagements/eng1', { allocationPct: 50 });
    svc.remove('p1', 'eng1');
    expect(api.del).toHaveBeenCalledWith('/projects/p1/engagements/eng1');
    svc.history('p1');
    expect(api.get).toHaveBeenCalledWith('/projects/p1/engagements/history');
  });
});

describe('HelpService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new HelpService(api as unknown as ApiClient);
    svc.tickets();
    expect(api.get).toHaveBeenCalledWith('/help/tickets');
    svc.getTicket('t1');
    expect(api.get).toHaveBeenCalledWith('/help/tickets/t1');
    svc.createTicket({ subject: 'Help' } as never);
    expect(api.post).toHaveBeenCalledWith('/help/tickets', { subject: 'Help' });
    svc.assignTicket('t1', 'u1', 'Agent');
    expect(api.patch).toHaveBeenCalledWith('/help/tickets/t1', { assigneeId: 'u1', assigneeName: 'Agent' });
    svc.assignTicket('t1', null);
    expect(api.patch).toHaveBeenCalledWith('/help/tickets/t1', { assigneeId: null, assigneeName: undefined });
    svc.bulkTickets({ action: 'resolve', ids: ['t1'] });
    expect(api.post).toHaveBeenCalledWith('/help/tickets/bulk', { action: 'resolve', ids: ['t1'] });
    svc.bulkTickets({ action: 'resolve', ids: ['t1'] }, true);
    expect(api.post).toHaveBeenCalledWith('/help/tickets/bulk?dryRun=1', { action: 'resolve', ids: ['t1'] });
    svc.exportTickets({ status: 'open' } as never);
    expect(api.get).toHaveBeenCalledWith('/help/tickets/export?status=open');
  });
});

describe('KnowledgeBaseService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new KnowledgeBaseService(api as unknown as ApiClient);
    svc.listCategories();
    expect(api.get).toHaveBeenCalledWith('/knowledge-base/categories');
    svc.getCategory('c1');
    expect(api.get).toHaveBeenCalledWith('/knowledge-base/categories/c1');
    svc.createCategory({ name: 'Cat' } as never);
    expect(api.post).toHaveBeenCalledWith('/knowledge-base/categories', { name: 'Cat' });
    svc.updateCategory('c1', { name: 'Cat2' });
    expect(api.patch).toHaveBeenCalledWith('/knowledge-base/categories/c1', { name: 'Cat2' });
    svc.categoryArticles('c1');
    expect(api.get).toHaveBeenCalledWith('/knowledge-base/categories/c1/articles');
    svc.deleteCategory('c1');
    expect(api.del).toHaveBeenCalledWith('/knowledge-base/categories/c1');
    svc.listArticles();
    expect(api.get).toHaveBeenCalledWith('/knowledge-base/articles');
    svc.getArticle('a1');
    expect(api.get).toHaveBeenCalledWith('/knowledge-base/articles/a1');
    svc.createArticle({ title: 'Art' } as never);
    expect(api.post).toHaveBeenCalledWith('/knowledge-base/articles', { title: 'Art' });
    svc.updateArticle('a1', { title: 'Art2' });
    expect(api.patch).toHaveBeenCalledWith('/knowledge-base/articles/a1', { title: 'Art2' });
    svc.publishArticle('a1');
    expect(api.post).toHaveBeenCalledWith('/knowledge-base/articles/a1/publish', {});
    svc.archiveArticle('a1');
    expect(api.post).toHaveBeenCalledWith('/knowledge-base/articles/a1/archive', {});
    svc.recordView('a1');
    expect(api.post).toHaveBeenCalledWith('/knowledge-base/articles/a1/view', {});
    svc.feedback('a1', true);
    expect(api.post).toHaveBeenCalledWith('/knowledge-base/articles/a1/feedback', { helpful: true });
    svc.deleteArticle('a1');
    expect(api.del).toHaveBeenCalledWith('/knowledge-base/articles/a1');
  });
});

describe('NotificationService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new NotificationService(api as unknown as ApiClient);
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/notifications');
    svc.get('n1');
    expect(api.get).toHaveBeenCalledWith('/notifications/n1');
    svc.send({ userId: 'u1', title: 'Hi' } as never);
    expect(api.post).toHaveBeenCalledWith('/notifications', { userId: 'u1', title: 'Hi' });
    svc.markRead('n1');
    expect(api.patch).toHaveBeenCalledWith('/notifications/n1/read');
    svc.readAll();
    expect(api.post).toHaveBeenCalledWith('/notifications/read-all');
    svc.retry('n1');
    expect(api.post).toHaveBeenCalledWith('/notifications/n1/retry');
    svc.queueStats();
    expect(api.get).toHaveBeenCalledWith('/notifications/queue/stats');
    svc.adminRetryDeadLetter('dl1');
    expect(api.post).toHaveBeenCalledWith('/notifications/queue/dead-letters/dl1/retry');
    svc.listTemplates();
    expect(api.get).toHaveBeenCalledWith('/notification-templates');
    svc.getTemplate('t1');
    expect(api.get).toHaveBeenCalledWith('/notification-templates/t1');
  });
});

describe('OpsService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new OpsService(api as unknown as ApiClient);
    svc.listJobs();
    expect(api.get).toHaveBeenCalledWith('/jobs');
    svc.getJob('j1');
    expect(api.get).toHaveBeenCalledWith('/jobs/j1');
    svc.createJob({ name: 'Job' } as never);
    expect(api.post).toHaveBeenCalledWith('/jobs', { name: 'Job' });
    svc.updateJob('j1', { name: 'Job2' });
    expect(api.patch).toHaveBeenCalledWith('/jobs/j1', { name: 'Job2' });
    svc.runJob('j1');
    expect(api.post).toHaveBeenCalledWith('/jobs/j1/run', {});
    svc.jobRuns('j1');
    expect(api.get).toHaveBeenCalledWith('/jobs/j1/runs');
    svc.deleteJob('j1');
    expect(api.del).toHaveBeenCalledWith('/jobs/j1');
    svc.listBuckets();
    expect(api.get).toHaveBeenCalledWith('/storage/buckets');
    svc.getBucket('b1');
    expect(api.get).toHaveBeenCalledWith('/storage/buckets/b1');
    svc.createBucket({ name: 'Bucket' } as never);
    expect(api.post).toHaveBeenCalledWith('/storage/buckets', { name: 'Bucket' });
    svc.updateBucket('b1', { name: 'Bucket2' });
    expect(api.patch).toHaveBeenCalledWith('/storage/buckets/b1', { name: 'Bucket2' });
    svc.bucketObjects('b1');
    expect(api.get).toHaveBeenCalledWith('/storage/buckets/b1/objects');
    svc.addObject('b1', { key: 'file.txt' } as never);
    expect(api.post).toHaveBeenCalledWith('/storage/buckets/b1/objects', { key: 'file.txt' });
    svc.deleteBucket('b1');
    expect(api.del).toHaveBeenCalledWith('/storage/buckets/b1');
    svc.logs();
    expect(api.get).toHaveBeenCalledWith('/logs');
  });
});

describe('PlatformService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new PlatformService(api as unknown as ApiClient);
    svc.listFlags();
    expect(api.get).toHaveBeenCalledWith('/platform/feature-flags');
    svc.getFlag('f1');
    expect(api.get).toHaveBeenCalledWith('/platform/feature-flags/f1');
    svc.createFlag({ key: 'beta.x' } as never);
    expect(api.post).toHaveBeenCalledWith('/platform/feature-flags', { key: 'beta.x' });
    svc.updateFlag('f1', { key: 'beta.y' });
    expect(api.patch).toHaveBeenCalledWith('/platform/feature-flags/f1', { key: 'beta.y' });
    svc.toggleFlag('f1', true);
    expect(api.post).toHaveBeenCalledWith('/platform/feature-flags/f1/toggle', { enabled: true });
    svc.archiveFlag('f1');
    expect(api.del).toHaveBeenCalledWith('/platform/feature-flags/f1');
    svc.evaluateFlag('beta.x');
    expect(api.get).toHaveBeenCalledWith('/platform/feature-flags/evaluate/beta.x');
    svc.evaluateFlag('beta.x', 'tenant-1');
    expect(api.get).toHaveBeenCalledWith('/platform/feature-flags/evaluate/beta.x?tenantId=tenant-1');
    svc.flagOverrides('f1');
    expect(api.get).toHaveBeenCalledWith('/platform/feature-flags/f1/overrides');
    svc.setFlagOverride('f1', 'tenant-1', true);
    expect(api.put).toHaveBeenCalledWith('/platform/feature-flags/f1/overrides', { tenantId: 'tenant-1', enabled: true });
    svc.removeFlagOverride('f1', 'tenant-1');
    expect(api.del).toHaveBeenCalledWith('/platform/feature-flags/f1/overrides/tenant-1');
    svc.listLicenses();
    expect(api.get).toHaveBeenCalledWith('/platform/licenses');
    svc.getLicense('l1');
    expect(api.get).toHaveBeenCalledWith('/platform/licenses/l1');
    svc.createLicense({ tenantId: 't1' } as never);
    expect(api.post).toHaveBeenCalledWith('/platform/licenses', { tenantId: 't1' });
    svc.updateLicense('l1', { tenantId: 't2' } as never);
    expect(api.patch).toHaveBeenCalledWith('/platform/licenses/l1', { tenantId: 't2' });
    svc.revokeLicense('l1', 'non-payment');
    expect(api.post).toHaveBeenCalledWith('/platform/licenses/l1/revoke', { reason: 'non-payment' });
  });
});

describe('ProjectRequestService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new ProjectRequestService(api as unknown as ApiClient);
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/project-requests');
    svc.get('r1');
    expect(api.get).toHaveBeenCalledWith('/project-requests/r1');
    svc.create({ title: 'New project' });
    expect(api.post).toHaveBeenCalledWith('/project-requests', { title: 'New project' });
    svc.update('r1', { title: 'Renamed' });
    expect(api.patch).toHaveBeenCalledWith('/project-requests/r1', { title: 'Renamed' });
    svc.approve('r1');
    expect(api.post).toHaveBeenCalledWith('/project-requests/r1/approve', {});
    svc.reject('r1', { note: 'no budget' });
    expect(api.post).toHaveBeenCalledWith('/project-requests/r1/reject', { note: 'no budget' });
    svc.cancel('r1');
    expect(api.post).toHaveBeenCalledWith('/project-requests/r1/cancel', {});
    svc.history('r1');
    expect(api.get).toHaveBeenCalledWith('/project-requests/r1/history');
  });
});

describe('ProjectService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new ProjectService(api as unknown as ApiClient);
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/projects');
    svc.get('p1');
    expect(api.get).toHaveBeenCalledWith('/projects/p1');
    svc.create({ name: 'Project X' });
    expect(api.post).toHaveBeenCalledWith('/projects', { name: 'Project X' });
    svc.update('p1', { name: 'Renamed' });
    expect(api.patch).toHaveBeenCalledWith('/projects/p1', { name: 'Renamed', expectedUpdatedAt: undefined }, undefined);
    // (doc 20) restore flow: expectedUpdatedAt merges into the body, restoreOf becomes the x-restore-of header.
    svc.update('p1', { name: 'Restored' }, { expectedUpdatedAt: '2026-07-01T00:00:00.000Z', restoreOf: 'audit-log-1' });
    expect(api.patch).toHaveBeenCalledWith(
      '/projects/p1',
      { name: 'Restored', expectedUpdatedAt: '2026-07-01T00:00:00.000Z' },
      { headers: { 'x-restore-of': 'audit-log-1' } },
    );
    svc.remove('p1');
    expect(api.del).toHaveBeenCalledWith('/projects/p1');
    svc.timeline('p1');
    expect(api.get).toHaveBeenCalledWith('/projects/p1/timeline');
    svc.attachments('p1');
    expect(api.get).toHaveBeenCalledWith('/projects/p1/attachments');
    svc.members('p1');
    expect(api.get).toHaveBeenCalledWith('/projects/p1/members');
    svc.comments('p1');
    expect(api.get).toHaveBeenCalledWith('/projects/p1/comments');
    svc.addComment('p1', { type: 'doc' });
    expect(api.post).toHaveBeenCalledWith('/projects/p1/comments', { bodyJson: { type: 'doc' } });
    svc.activity('p1');
    expect(api.get).toHaveBeenCalledWith('/projects/p1/activity');
    // Doc 30
    svc.projectsForClient('company-1');
    expect(api.get).toHaveBeenCalledWith('/clients/company-1/projects');
    svc.clientSummaries();
    expect(api.get).toHaveBeenCalledWith('/clients/summary');
    svc.bulk({ action: 'archive', ids: ['p1'] });
    expect(api.post).toHaveBeenCalledWith('/projects/bulk', { action: 'archive', ids: ['p1'] });
    svc.bulk({ action: 'delete', ids: ['p1'] }, true);
    expect(api.post).toHaveBeenCalledWith('/projects/bulk?dryRun=1', { action: 'delete', ids: ['p1'] });
    svc.export({ status: 'active' });
    expect(api.get).toHaveBeenCalledWith('/projects/export?status=active');
  });
});

describe('ReleasesService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new ReleasesService(api as unknown as ApiClient);
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/releases');
    svc.get('r1');
    expect(api.get).toHaveBeenCalledWith('/releases/r1');
    svc.create({ version: '1.0.0' } as never);
    expect(api.post).toHaveBeenCalledWith('/releases', { version: '1.0.0' });
    svc.update('r1', { version: '1.0.1' } as never);
    expect(api.patch).toHaveBeenCalledWith('/releases/r1', { version: '1.0.1' });
    svc.publish('r1');
    expect(api.post).toHaveBeenCalledWith('/releases/r1/publish', {});
    svc.rollback('r1');
    expect(api.post).toHaveBeenCalledWith('/releases/r1/rollback', {});
    svc.remove('r1');
    expect(api.del).toHaveBeenCalledWith('/releases/r1');
    svc.items('r1');
    expect(api.get).toHaveBeenCalledWith('/releases/r1/items');
    svc.addItem('r1', { title: 'Fix bug' } as never);
    expect(api.post).toHaveBeenCalledWith('/releases/r1/items', { title: 'Fix bug' });
    svc.removeItem('r1', 'item1');
    expect(api.del).toHaveBeenCalledWith('/releases/r1/items/item1');
    svc.deployments();
    expect(api.get).toHaveBeenCalledWith('/deployments');
    svc.getDeployment('d1');
    expect(api.get).toHaveBeenCalledWith('/deployments/d1');
    svc.recordDeployment({ releaseId: 'r1', environment: 'staging' } as never);
    expect(api.post).toHaveBeenCalledWith('/deployments', { releaseId: 'r1', environment: 'staging' });
    svc.updateDeployment('d1', 'succeeded', 'ok');
    expect(api.patch).toHaveBeenCalledWith('/deployments/d1', { status: 'succeeded', notes: 'ok' });
  });
});

describe('SalesService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new SalesService(api as unknown as ApiClient);
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/deals');
    svc.get('d1');
    expect(api.get).toHaveBeenCalledWith('/deals/d1');
    svc.moveStage('d1', 'negotiation');
    expect(api.patch).toHaveBeenCalledWith('/deals/d1', { stage: 'negotiation' });
    svc.pipeline();
    expect(api.get).toHaveBeenCalledWith('/sales/pipeline');
    svc.forecast();
    expect(api.get).toHaveBeenCalledWith('/sales/forecast');
    svc.revenue();
    expect(api.get).toHaveBeenCalledWith('/sales/revenue');
    svc.members('d1');
    expect(api.get).toHaveBeenCalledWith('/deals/d1/members');
    svc.activity('d1');
    expect(api.get).toHaveBeenCalledWith('/deals/d1/activity');
    svc.timeline('d1');
    expect(api.get).toHaveBeenCalledWith('/deals/d1/timeline');
    svc.governance('d1');
    expect(api.get).toHaveBeenCalledWith('/deals/d1/governance');
    svc.approveGovernance('d1', 'appr1', 'ok');
    expect(api.post).toHaveBeenCalledWith('/deals/d1/governance/approvals/appr1/approve', { note: 'ok' });
    svc.rejectGovernance('d1', 'appr1', 'too high');
    expect(api.post).toHaveBeenCalledWith('/deals/d1/governance/approvals/appr1/reject', { note: 'too high' });
    svc.assign('d1', 'u1', 'Rep');
    expect(api.patch).toHaveBeenCalledWith('/deals/d1', { ownerId: 'u1', ownerName: 'Rep' });
    svc.assign('d1', null);
    expect(api.patch).toHaveBeenCalledWith('/deals/d1', { ownerId: null, ownerName: undefined });
    svc.bulk({ action: 'change-stage', ids: ['d1'], params: { stage: 'won' } });
    expect(api.post).toHaveBeenCalledWith('/deals/bulk', {
      action: 'change-stage',
      ids: ['d1'],
      params: { stage: 'won' },
    });
    svc.bulk({ action: 'delete', ids: ['d1'] }, true);
    expect(api.post).toHaveBeenCalledWith('/deals/bulk?dryRun=1', { action: 'delete', ids: ['d1'] });
    svc.export({ stage: 'proposal' });
    expect(api.get).toHaveBeenCalledWith('/deals/export?stage=proposal');
  });
});

describe('SearchService', () => {
  it('builds the search route with the query string', () => {
    const api = fakeApiClient();
    new SearchService(api as unknown as ApiClient).search({ q: 'ada' } as never);
    expect(api.get).toHaveBeenCalledWith('/search?q=ada');
  });
});

describe('TalentoryService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new TalentoryService(api as unknown as ApiClient);
    svc.skills();
    expect(api.get).toHaveBeenCalledWith('/talentory/skills');
    svc.claims();
    expect(api.get).toHaveBeenCalledWith('/talentory/claims');
    svc.submitClaim({ skill: 'TypeScript', level: 4 });
    expect(api.post).toHaveBeenCalledWith('/talentory/claims', { skill: 'TypeScript', level: 4 });
    svc.learning();
    expect(api.get).toHaveBeenCalledWith('/talentory/learning');
    svc.roles();
    expect(api.get).toHaveBeenCalledWith('/talentory/roles');
    svc.competencies();
    expect(api.get).toHaveBeenCalledWith('/talentory/competencies');
    svc.assessments();
    expect(api.get).toHaveBeenCalledWith('/talentory/assessments');
    svc.progress();
    expect(api.get).toHaveBeenCalledWith('/talentory/progress');
  });
});

describe('TaskService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new TaskService(api as unknown as ApiClient);
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/tasks');
    svc.get('t1');
    expect(api.get).toHaveBeenCalledWith('/tasks/t1');
    svc.create({ title: 'Do the thing' });
    expect(api.post).toHaveBeenCalledWith('/tasks', { title: 'Do the thing' });
    svc.update('t1', { title: 'Renamed' });
    expect(api.patch).toHaveBeenCalledWith('/tasks/t1', { title: 'Renamed', expectedUpdatedAt: undefined }, undefined);
    svc.move('t1', { status: 'in-progress' });
    expect(api.patch).toHaveBeenCalledWith('/tasks/t1/move', { status: 'in-progress' });
    svc.remove('t1');
    expect(api.del).toHaveBeenCalledWith('/tasks/t1');
    // Doc 30 W6 — dryRun is a query flag, not a body field, so the confirm
    // dialog and the real run post the identical payload.
    svc.bulk({ action: 'delete', ids: ['t1'] });
    expect(api.post).toHaveBeenCalledWith('/tasks/bulk', { action: 'delete', ids: ['t1'] });
    svc.bulk({ action: 'delete', ids: ['t1'] }, true);
    expect(api.post).toHaveBeenCalledWith('/tasks/bulk?dryRun=1', { action: 'delete', ids: ['t1'] });
    svc.export({ status: 'todo' });
    expect(api.get).toHaveBeenCalledWith('/tasks/export?status=todo');
    svc.addComment('t1', { type: 'doc' });
    expect(api.post).toHaveBeenCalledWith('/tasks/t1/comments', { bodyJson: { type: 'doc' } });
    svc.setChecklistItem('t1', 'item1', true);
    expect(api.patch).toHaveBeenCalledWith('/tasks/t1/checklist/item1', { done: true });
    svc.sprints();
    expect(api.get).toHaveBeenCalledWith('/sprints');
    svc.epics();
    expect(api.get).toHaveBeenCalledWith('/epics');
    // Doc 30 additions
    svc.rollup('t1');
    expect(api.get).toHaveBeenCalledWith('/tasks/t1/rollup');
    svc.projectRollup('p1');
    expect(api.get).toHaveBeenCalledWith('/tasks/rollup?projectId=p1');
    svc.addDependency('t1', { taskId: 't2' });
    expect(api.post).toHaveBeenCalledWith('/tasks/t1/dependencies', { taskId: 't2' });
    svc.removeDependency('t1', 't2');
    expect(api.del).toHaveBeenCalledWith('/tasks/t1/dependencies/t2');
    svc.watch('t1');
    expect(api.post).toHaveBeenCalledWith('/tasks/t1/watchers/me', {});
    svc.unwatch('t1');
    expect(api.del).toHaveBeenCalledWith('/tasks/t1/watchers/me');
  });
});

describe('TenantService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new TenantService(api as unknown as ApiClient);
    svc.resolveBySlug('demo');
    expect(api.get).toHaveBeenCalledWith('/tenants/resolve?slug=demo');
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/tenants');
    svc.get('t1');
    expect(api.get).toHaveBeenCalledWith('/tenants/t1');
    svc.create({ name: 'Acme', slug: 'acme' });
    expect(api.post).toHaveBeenCalledWith('/tenants', { name: 'Acme', slug: 'acme' });
    svc.update('t1', { name: 'Acme Inc' });
    expect(api.patch).toHaveBeenCalledWith('/tenants/t1', { name: 'Acme Inc' });
    svc.remove('t1');
    expect(api.del).toHaveBeenCalledWith('/tenants/t1');
    svc.getBranding('t1');
    expect(api.get).toHaveBeenCalledWith('/tenants/t1/branding');
    svc.updateBranding('t1', { primaryColor: '#000' } as never);
    expect(api.patch).toHaveBeenCalledWith('/tenants/t1/branding', { primaryColor: '#000' });
    // Doc 21 — settings + translations.
    svc.getSettings('t1');
    expect(api.get).toHaveBeenCalledWith('/tenants/t1/settings');
    svc.updateSettings('t1', { locale: 'es' });
    expect(api.patch).toHaveBeenCalledWith('/tenants/t1/settings', { locale: 'es' });
    svc.listTranslationLocales('t1');
    expect(api.get).toHaveBeenCalledWith('/tenants/t1/translations');
    svc.getTranslations('t1', 'es');
    expect(api.get).toHaveBeenCalledWith('/tenants/t1/translations?locale=es');
    svc.upsertTranslations('t1', 'es', [{ key: 'portal.crm.leads.title', value: 'Prospectos' }]);
    expect(api.post).toHaveBeenCalledWith('/tenants/t1/translations', {
      locale: 'es',
      items: [{ key: 'portal.crm.leads.title', value: 'Prospectos' }],
    });
    svc.deleteTranslation('t1', 'es', 'portal.crm.leads.title');
    expect(api.del).toHaveBeenCalledWith('/tenants/t1/translations/es/portal.crm.leads.title');
  });
});

describe('WbsService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new WbsService(api as unknown as ApiClient);
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/wbs');
    svc.get('w1');
    expect(api.get).toHaveBeenCalledWith('/wbs/w1');
    svc.milestones('w1');
    expect(api.get).toHaveBeenCalledWith('/wbs/w1/milestones');
    svc.tasks('w1');
    expect(api.get).toHaveBeenCalledWith('/wbs/w1/tasks');
    svc.dependencies('w1');
    expect(api.get).toHaveBeenCalledWith('/wbs/w1/dependencies');
    svc.resources('w1');
    expect(api.get).toHaveBeenCalledWith('/wbs/w1/resources');
    svc.submit('w1');
    expect(api.post).toHaveBeenCalledWith('/wbs/w1/submit');
    svc.approve('w1', 'ok');
    expect(api.post).toHaveBeenCalledWith('/wbs/w1/approve', { note: 'ok' });
    svc.reject('w1', 'over budget');
    expect(api.post).toHaveBeenCalledWith('/wbs/w1/reject', { note: 'over budget' });
  });
});

describe('CrmService (remaining routes)', () => {
  it('builds every route not already covered by url-building.spec.ts', () => {
    const api = fakeApiClient();
    const svc = new CrmService(api as unknown as ApiClient);
    svc.updateLead('l1', { status: 'qualified' });
    expect(api.patch).toHaveBeenCalledWith('/crm/leads/l1', { status: 'qualified', expectedUpdatedAt: undefined }, undefined);
    svc.leadActivities('l1');
    expect(api.get).toHaveBeenCalledWith('/crm/leads/l1/activities');
    svc.leadTimeline('l1');
    expect(api.get).toHaveBeenCalledWith('/crm/leads/l1/timeline');
    svc.listContacts();
    expect(api.get).toHaveBeenCalledWith('/crm/contacts');
    svc.getContact('c1');
    expect(api.get).toHaveBeenCalledWith('/crm/contacts/c1');
    svc.createContact({ firstName: 'Ada' } as never);
    expect(api.post).toHaveBeenCalledWith('/crm/contacts', { firstName: 'Ada' });
    svc.contactActivities('c1');
    expect(api.get).toHaveBeenCalledWith('/crm/contacts/c1/activities');
    svc.contactTimeline('c1');
    expect(api.get).toHaveBeenCalledWith('/crm/contacts/c1/timeline');
    svc.listCompanies();
    expect(api.get).toHaveBeenCalledWith('/crm/companies');
    svc.getCompany('co1');
    expect(api.get).toHaveBeenCalledWith('/crm/companies/co1');
    svc.createCompany({ name: 'Acme' } as never);
    expect(api.post).toHaveBeenCalledWith('/crm/companies', { name: 'Acme' });
    svc.updateCompany('co1', { name: 'Acme Inc' });
    expect(api.patch).toHaveBeenCalledWith('/crm/companies/co1', { name: 'Acme Inc' });
    svc.companyContacts('co1');
    expect(api.get).toHaveBeenCalledWith('/crm/companies/co1/contacts');
    svc.companyActivities('co1');
    expect(api.get).toHaveBeenCalledWith('/crm/companies/co1/activities');
    svc.companyTimeline('co1');
    expect(api.get).toHaveBeenCalledWith('/crm/companies/co1/timeline');
    svc.listActivities();
    expect(api.get).toHaveBeenCalledWith('/crm/activities');
    svc.getActivity('act1');
    expect(api.get).toHaveBeenCalledWith('/crm/activities/act1');
    svc.createActivity({ type: 'call' } as never);
    expect(api.post).toHaveBeenCalledWith('/crm/activities', { type: 'call' });
  });
});

describe('RbacService (remaining routes)', () => {
  it('builds every route not already covered by url-building.spec.ts', () => {
    const api = fakeApiClient();
    const svc = new RbacService(api as unknown as ApiClient);
    svc.getUserAuthorization('u1');
    expect(api.get).toHaveBeenCalledWith('/authorization/users/u1');
    svc.getEffectiveGrants('u1');
    expect(api.get).toHaveBeenCalledWith('/authorization/users/u1/effective');
    svc.getUserPermissions('u1');
    expect(api.get).toHaveBeenCalledWith('/authorization/users/u1/permissions');
    svc.getUserRoles('u1');
    expect(api.get).toHaveBeenCalledWith('/authorization/users/u1/roles');
    svc.listRoles();
    expect(api.get).toHaveBeenCalledWith('/roles');
    svc.getRole('r1');
    expect(api.get).toHaveBeenCalledWith('/roles/r1');
    svc.createRole({ name: 'QA', slug: 'qa' });
    expect(api.post).toHaveBeenCalledWith('/roles', { name: 'QA', slug: 'qa' });
    svc.updateRole('r1', { name: 'QA2' });
    expect(api.patch).toHaveBeenCalledWith('/roles/r1', { name: 'QA2' });
    svc.removeRoleDefinition('r1');
    expect(api.del).toHaveBeenCalledWith('/roles/r1');
    svc.cloneRole('r1', { name: 'QA Clone', slug: 'qa-clone' });
    expect(api.post).toHaveBeenCalledWith('/roles/r1/clone', { name: 'QA Clone', slug: 'qa-clone' });
    svc.listRoleAssignments('r1');
    expect(api.get).toHaveBeenCalledWith('/roles/r1/assignments');
    svc.listPermissions();
    expect(api.get).toHaveBeenCalledWith('/permissions');
    svc.listPermissionGroups();
    expect(api.get).toHaveBeenCalledWith('/permission-groups');
    svc.listOverrides('u1');
    expect(api.get).toHaveBeenCalledWith('/authorization/users/u1/overrides');
    svc.createOverride('u1', { permissionKey: 'crm.lead.read', effect: 'ALLOW' });
    expect(api.post).toHaveBeenCalledWith('/authorization/users/u1/overrides', { permissionKey: 'crm.lead.read', effect: 'ALLOW' });
    svc.revokeOverride('u1', 'o1');
    expect(api.del).toHaveBeenCalledWith('/authorization/users/u1/overrides/o1');
    svc.listDelegations('u1');
    expect(api.get).toHaveBeenCalledWith('/authorization/users/u1/delegations');
    svc.createDelegation({ fromUserId: 'u1', toUserId: 'u2', startsAt: '2026-01-01', endsAt: '2026-01-08' });
    expect(api.post).toHaveBeenCalledWith('/authorization/delegations', {
      fromUserId: 'u1',
      toUserId: 'u2',
      startsAt: '2026-01-01',
      endsAt: '2026-01-08',
    });
    svc.revokeDelegation('d1');
    expect(api.del).toHaveBeenCalledWith('/authorization/delegations/d1');
    svc.listPendingAccessRequests();
    expect(api.get).toHaveBeenCalledWith('/authorization/access-requests/pending');
    svc.listAccessRequestsForUser('u1');
    expect(api.get).toHaveBeenCalledWith('/authorization/users/u1/access-requests');
    svc.createAccessRequest({ userId: 'u1', permissionKey: 'crm.lead.read' });
    expect(api.post).toHaveBeenCalledWith('/authorization/access-requests', { userId: 'u1', permissionKey: 'crm.lead.read' });
    svc.approveAccessRequest('ar1', '2026-02-01');
    expect(api.post).toHaveBeenCalledWith('/authorization/access-requests/ar1/approve', { expiresAt: '2026-02-01' });
    svc.rejectAccessRequest('ar1', 'not needed');
    expect(api.post).toHaveBeenCalledWith('/authorization/access-requests/ar1/reject', { reason: 'not needed' });
    svc.listOrgUnits();
    expect(api.get).toHaveBeenCalledWith('/authorization/org-units');
    svc.createOrgUnit({ name: 'Engineering', type: 'DEPARTMENT' });
    expect(api.post).toHaveBeenCalledWith('/authorization/org-units', { name: 'Engineering', type: 'DEPARTMENT' });
  });
});

describe('IdentityService (remaining routes)', () => {
  it('builds every route not already covered by url-building.spec.ts', async () => {
    const api = fakeApiClient();
    const svc = new IdentityService(api as unknown as ApiClient);
    svc.refresh('r1');
    expect(api.post).toHaveBeenCalledWith('/auth/refresh', { refreshToken: 'r1' });
    svc.logout('r1');
    expect(api.post).toHaveBeenCalledWith('/auth/logout', { refreshToken: 'r1' });
    svc.changePassword({ currentPassword: 'old', newPassword: 'new' });
    expect(api.post).toHaveBeenCalledWith('/auth/change-password', { currentPassword: 'old', newPassword: 'new' });
    svc.forgotPassword({ tenantId: 't1', email: 'a@b.com' });
    expect(api.post).toHaveBeenCalledWith('/auth/forgot-password', { tenantId: 't1', email: 'a@b.com' });
    svc.resetPassword({ token: 'tok', newPassword: 'new' });
    expect(api.post).toHaveBeenCalledWith('/auth/reset-password', { token: 'tok', newPassword: 'new' });
    svc.createInvitation({ email: 'a@b.com', roleIds: ['r1'] });
    expect(api.post).toHaveBeenCalledWith('/invitations', { email: 'a@b.com', roleIds: ['r1'] });
    svc.resendInvitation('i1', 'https://app/accept');
    expect(api.post).toHaveBeenCalledWith('/invitations/i1/resend', { redirectUrl: 'https://app/accept' });
    svc.revokeInvitation('i1');
    expect(api.del).toHaveBeenCalledWith('/invitations/i1');
    svc.acceptInvitation({ token: 'tok', password: 'pw' });
    expect(api.post).toHaveBeenCalledWith('/invitations/accept', { token: 'tok', password: 'pw' });
    svc.setupMfa();
    expect(api.post).toHaveBeenCalledWith('/auth/mfa/setup');
    svc.confirmMfa('123456');
    expect(api.post).toHaveBeenCalledWith('/auth/mfa/confirm', { code: '123456' });
    svc.disableMfa('123456');
    expect(api.post).toHaveBeenCalledWith('/auth/mfa/disable', { code: '123456' });
    svc.getProfile();
    expect(api.get).toHaveBeenCalledWith('/users/me');
    svc.updateProfile({ firstName: 'Ada' });
    expect(api.patch).toHaveBeenCalledWith('/users/me', { firstName: 'Ada' });
    svc.listSessions();
    expect(api.get).toHaveBeenCalledWith('/sessions');
    svc.revokeOtherSessions();
    expect(api.del).toHaveBeenCalledWith('/sessions/others');
    svc.getPasswordPolicy();
    expect(api.get).toHaveBeenCalledWith('/policies/password');
    svc.updatePasswordPolicy({ minLength: 12 } as never);
    expect(api.put).toHaveBeenCalledWith('/policies/password', { minLength: 12 });
    svc.getSessionPolicy();
    expect(api.get).toHaveBeenCalledWith('/policies/session');
    svc.updateSessionPolicy({ idleTimeoutMinutes: 30 } as never);
    expect(api.put).toHaveBeenCalledWith('/policies/session', { idleTimeoutMinutes: 30 });
    svc.listApiTokens();
    expect(api.get).toHaveBeenCalledWith('/api-tokens');
    svc.createApiToken('CI token');
    expect(api.post).toHaveBeenCalledWith('/api-tokens', { name: 'CI token' });
    svc.revokeApiToken('tok1');
    expect(api.del).toHaveBeenCalledWith('/api-tokens/tok1');
  });
});

describe('BillingService (remaining routes)', () => {
  it('builds every route not already covered by url-building.spec.ts', () => {
    const api = fakeApiClient();
    const svc = new BillingService(api as unknown as ApiClient);
    svc.getPlan('p1');
    expect(api.get).toHaveBeenCalledWith('/billing/plans/p1');
    svc.updatePlan('p1', { name: 'Pro' });
    expect(api.patch).toHaveBeenCalledWith('/billing/plans/p1', { name: 'Pro' });
    svc.listSubscriptions();
    expect(api.get).toHaveBeenCalledWith('/billing/subscriptions');
    svc.getSubscription('s1');
    expect(api.get).toHaveBeenCalledWith('/billing/subscriptions/s1');
    svc.createSubscription({ planId: 'p1', customerTenantId: 't1' } as never);
    expect(api.post).toHaveBeenCalledWith('/billing/subscriptions', { planId: 'p1', customerTenantId: 't1' });
    svc.updateSubscription('s1', { planId: 'p2' } as never);
    expect(api.patch).toHaveBeenCalledWith('/billing/subscriptions/s1', { planId: 'p2' });
    svc.cancelSubscription('s1', true);
    expect(api.post).toHaveBeenCalledWith('/billing/subscriptions/s1/cancel', { atPeriodEnd: true });
    svc.listInvoices();
    expect(api.get).toHaveBeenCalledWith('/billing/invoices');
    svc.getInvoice('inv1');
    expect(api.get).toHaveBeenCalledWith('/billing/invoices/inv1');
    svc.createInvoice({ customerTenantId: 't1', amountCents: 1000 } as never);
    expect(api.post).toHaveBeenCalledWith('/billing/invoices', { customerTenantId: 't1', amountCents: 1000 });
    svc.issueInvoice('inv1');
    expect(api.post).toHaveBeenCalledWith('/billing/invoices/inv1/issue', {});
    svc.voidInvoice('inv1');
    expect(api.post).toHaveBeenCalledWith('/billing/invoices/inv1/void', {});
    svc.invoicePayments('inv1');
    expect(api.get).toHaveBeenCalledWith('/billing/invoices/inv1/payments');
    svc.listPayments();
    expect(api.get).toHaveBeenCalledWith('/billing/payments');
    svc.getPayment('pay1');
    expect(api.get).toHaveBeenCalledWith('/billing/payments/pay1');
    svc.recordPayment({ invoiceId: 'inv1', amountCents: 1000 } as never);
    expect(api.post).toHaveBeenCalledWith('/billing/payments', { invoiceId: 'inv1', amountCents: 1000 });
    svc.refundPayment('pay1', 'duplicate charge');
    expect(api.post).toHaveBeenCalledWith('/billing/payments/pay1/refund', { reason: 'duplicate charge' });
  });
});

describe('TimesheetService (remaining routes)', () => {
  it('builds every route not already covered by url-building.spec.ts', () => {
    const api = fakeApiClient();
    const svc = new TimesheetService(api as unknown as ApiClient);
    svc.list();
    expect(api.get).toHaveBeenCalledWith('/timesheets');
    svc.get('ts1');
    expect(api.get).toHaveBeenCalledWith('/timesheets/ts1');
    svc.summary();
    expect(api.get).toHaveBeenCalledWith('/timesheets/summary');
    svc.reject('ts1', 'missing hours');
    expect(api.post).toHaveBeenCalledWith('/timesheets/ts1/reject', { note: 'missing hours' });
    svc.addComment('ts1', 'please revise');
    expect(api.post).toHaveBeenCalledWith('/timesheets/ts1/comments', { body: 'please revise' });
    svc.requestBackdated({ date: '2026-06-01', hours: 8 } as never);
    expect(api.post).toHaveBeenCalledWith('/timesheets/backdated-requests', { date: '2026-06-01', hours: 8 });
    // Doc 30
    svc.logTimeFromTask({ taskId: 't1', date: '2026-06-01', hours: 2 });
    expect(api.post).toHaveBeenCalledWith('/timesheets/entries/from-task', { taskId: 't1', date: '2026-06-01', hours: 2 });
  });
});

describe('MetadataService', () => {
  it('builds every route', () => {
    const api = fakeApiClient();
    const svc = new MetadataService(api as unknown as ApiClient);
    svc.listEntities();
    expect(api.get).toHaveBeenCalledWith('/metadata/entities');
    svc.listFields('leads');
    expect(api.get).toHaveBeenCalledWith('/metadata/leads/fields');
    svc.listFields('leads', true);
    expect(api.get).toHaveBeenCalledWith('/metadata/leads/fields?archived=true');
    svc.createField('leads', { key: 'cf_industry', label: 'Industry', type: 'TEXT' });
    expect(api.post).toHaveBeenCalledWith('/metadata/leads/fields', { key: 'cf_industry', label: 'Industry', type: 'TEXT' });
    svc.updateField('leads', 'f1', { label: 'Industry v2' });
    expect(api.put).toHaveBeenCalledWith('/metadata/leads/fields/f1', { label: 'Industry v2' });
    svc.reorderFields('leads', ['f1', 'f2']);
    expect(api.post).toHaveBeenCalledWith('/metadata/leads/fields/reorder', { ids: ['f1', 'f2'] });
    svc.archiveField('leads', 'f1');
    expect(api.post).toHaveBeenCalledWith('/metadata/leads/fields/f1/archive', {});
    svc.listPicklistValues('leads', 'f1');
    expect(api.get).toHaveBeenCalledWith('/metadata/leads/fields/f1/picklist');
    svc.addPicklistValue('leads', 'f1', { value: 'gold', label: 'Gold' });
    expect(api.post).toHaveBeenCalledWith('/metadata/leads/fields/f1/picklist/values', { value: 'gold', label: 'Gold' });
    svc.updatePicklistValue('leads', 'f1', 'v1', { active: false });
    expect(api.put).toHaveBeenCalledWith('/metadata/leads/fields/f1/picklist/values/v1', { active: false });
    svc.getLayout('leads');
    expect(api.get).toHaveBeenCalledWith('/metadata/leads/layout');
    svc.saveLayout('leads', [{ id: 's1', title: 'Details', fieldKeys: ['cf_industry'] }]);
    expect(api.put).toHaveBeenCalledWith('/metadata/leads/layout', { sections: [{ id: 's1', title: 'Details', fieldKeys: ['cf_industry'] }] });
  });
});
