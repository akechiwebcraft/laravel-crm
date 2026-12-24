/**
 * Service clients never touch axios directly — they call the injected
 * ApiClient's typed verbs. These specs assert each client builds the right
 * method + URL + body against a fake ApiClient, without any real HTTP.
 */
import type { ApiClient } from '../core/api-client';
import { CrmService } from './crm';
import { RbacService } from './rbac';
import { IdentityService } from './identity';
import { TimesheetService } from './timesheet';
import { BillingService } from './billing';
import { HealthService } from './health';
import { AuditService } from './audit';
import { NotificationService } from './notification';
import { buildQuery } from './query';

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

describe('buildQuery', () => {
  it('serializes defined, non-empty entries as a query string', () => {
    expect(buildQuery({ page: 2, pageSize: 20, search: 'ada' })).toBe('?page=2&pageSize=20&search=ada');
  });

  it('omits undefined, null, and empty-string values', () => {
    expect(buildQuery({ search: undefined, status: null, tag: '', page: 1 } as never)).toBe('?page=1');
  });

  it('returns an empty string for no query at all', () => {
    expect(buildQuery(undefined)).toBe('');
    expect(buildQuery({})).toBe('');
  });
});

describe('CrmService URL building', () => {
  it('lists leads with the query string appended', () => {
    const api = fakeApiClient();
    new CrmService(api as unknown as ApiClient).listLeads({ page: 1, pageSize: 10 });
    expect(api.get).toHaveBeenCalledWith('/crm/leads?page=1&pageSize=10');
  });

  it('lists leads with no query at all when none is given', () => {
    const api = fakeApiClient();
    new CrmService(api as unknown as ApiClient).listLeads();
    expect(api.get).toHaveBeenCalledWith('/crm/leads');
  });

  it('creates a lead via POST with the input as the body', () => {
    const api = fakeApiClient();
    const input = { name: 'Ada Lovelace', email: 'ada@example.com' };
    new CrmService(api as unknown as ApiClient).createLead(input);
    expect(api.post).toHaveBeenCalledWith('/crm/leads', input);
  });

  it('URL-encodes the id in path-parameterized routes', () => {
    const api = fakeApiClient();
    new CrmService(api as unknown as ApiClient).getLead('id with spaces/slash');
    expect(api.get).toHaveBeenCalledWith('/crm/leads/id%20with%20spaces%2Fslash');
  });

  it('converts a lead via POST to the /convert sub-resource with an empty body', () => {
    const api = fakeApiClient();
    new CrmService(api as unknown as ApiClient).convertLead('lead-1');
    expect(api.post).toHaveBeenCalledWith('/crm/leads/lead-1/convert', {});
  });

  it('updates a contact via PATCH', () => {
    const api = fakeApiClient();
    new CrmService(api as unknown as ApiClient).updateContact('c-1', { title: 'CTO' });
    expect(api.patch).toHaveBeenCalledWith('/crm/contacts/c-1', { title: 'CTO' });
  });
});

describe('RbacService URL building', () => {
  it('posts a permission check to /authorization/check', () => {
    const api = fakeApiClient();
    const body = { userId: 'u-1', permissions: ['crm.lead.read'] };
    new RbacService(api as unknown as ApiClient).check(body);
    expect(api.post).toHaveBeenCalledWith('/authorization/check', body);
  });

  it('assigns a role via POST with { roleId } as the body', () => {
    const api = fakeApiClient();
    new RbacService(api as unknown as ApiClient).assignRole('u-1', 'role-1');
    expect(api.post).toHaveBeenCalledWith('/authorization/users/u-1/roles', { roleId: 'role-1' });
  });

  it('removes a role via DELETE on the nested path', () => {
    const api = fakeApiClient();
    new RbacService(api as unknown as ApiClient).removeRole('u-1', 'role-1');
    expect(api.del).toHaveBeenCalledWith('/authorization/users/u-1/roles/role-1');
  });

  it('builds the diff URL with an against= query param', () => {
    const api = fakeApiClient();
    new RbacService(api as unknown as ApiClient).diffRoles('role-1', 'role-2');
    expect(api.get).toHaveBeenCalledWith('/roles/role-1/diff?against=role-2');
  });

  it('sets role permissions via PUT', () => {
    const api = fakeApiClient();
    new RbacService(api as unknown as ApiClient).setRolePermissions('role-1', ['crm.lead.*']);
    expect(api.put).toHaveBeenCalledWith('/roles/role-1/permissions', { permissionKeys: ['crm.lead.*'] });
  });
});

describe('IdentityService URL building', () => {
  it('logs in via POST /auth/login', () => {
    const api = fakeApiClient();
    const body = { tenantId: 'demo', email: 'a@b.com', password: 'x' };
    new IdentityService(api as unknown as ApiClient).login(body as never);
    expect(api.post).toHaveBeenCalledWith('/auth/login', body);
  });

  it('reads the current principal from /auth/me', () => {
    const api = fakeApiClient();
    new IdentityService(api as unknown as ApiClient).me();
    expect(api.get).toHaveBeenCalledWith('/auth/me');
  });

  it('lists invitations with an optional status filter', () => {
    const api = fakeApiClient();
    const svc = new IdentityService(api as unknown as ApiClient);
    svc.listInvitations();
    expect(api.get).toHaveBeenCalledWith('/invitations');
    svc.listInvitations('pending');
    expect(api.get).toHaveBeenCalledWith('/invitations?status=pending');
  });

  it('revokes a session via DELETE /sessions/:id', () => {
    const api = fakeApiClient();
    new IdentityService(api as unknown as ApiClient).revokeSession('sess-1');
    expect(api.del).toHaveBeenCalledWith('/sessions/sess-1');
  });
});

describe('TimesheetService URL building', () => {
  it('fetches entries with the date range as a query string', () => {
    const api = fakeApiClient();
    new TimesheetService(api as unknown as ApiClient).entries({ from: '2026-07-01', to: '2026-07-07' });
    expect(api.get).toHaveBeenCalledWith('/timesheets/entries?from=2026-07-01&to=2026-07-07');
  });

  it('submits a timesheet via POST with no body', () => {
    const api = fakeApiClient();
    new TimesheetService(api as unknown as ApiClient).submit('ts-1');
    expect(api.post).toHaveBeenCalledWith('/timesheets/ts-1/submit');
  });

  it('approves a timesheet with an optional note', () => {
    const api = fakeApiClient();
    new TimesheetService(api as unknown as ApiClient).approve('ts-1', 'looks good');
    expect(api.post).toHaveBeenCalledWith('/timesheets/ts-1/approve', { note: 'looks good' });
  });
});

describe('BillingService URL building', () => {
  it('lists plans with the query string appended', () => {
    const api = fakeApiClient();
    new BillingService(api as unknown as ApiClient).listPlans({ tier: 'enterprise' });
    expect(api.get).toHaveBeenCalledWith('/billing/plans?tier=enterprise');
  });

  it('pays an invoice via POST, defaulting the body to {}', () => {
    const api = fakeApiClient();
    new BillingService(api as unknown as ApiClient).payInvoice('inv-1');
    expect(api.post).toHaveBeenCalledWith('/billing/invoices/inv-1/pay', {});
  });

  it('archives (deletes) a plan via DELETE', () => {
    const api = fakeApiClient();
    new BillingService(api as unknown as ApiClient).archivePlan('plan-1');
    expect(api.del).toHaveBeenCalledWith('/billing/plans/plan-1');
  });
});

describe('HealthService URL building', () => {
  it('reads the gateway aggregate from /health', () => {
    const api = fakeApiClient();
    new HealthService(api as unknown as ApiClient).gateway();
    expect(api.get).toHaveBeenCalledWith('/health');
  });

  it('reads the per-service rollup from /health/services', () => {
    const api = fakeApiClient();
    new HealthService(api as unknown as ApiClient).services();
    expect(api.get).toHaveBeenCalledWith('/health/services');
  });
});

describe('AuditService cursor URL building (doc 12)', () => {
  it('listLogsCursor defaults limit to 50 when none is given', () => {
    const api = fakeApiClient();
    new AuditService(api as unknown as ApiClient).listLogsCursor();
    expect(api.get).toHaveBeenCalledWith('/audit/logs?limit=50');
  });

  it('listLogsCursor forwards an explicit cursor and limit', () => {
    const api = fakeApiClient();
    new AuditService(api as unknown as ApiClient).listLogsCursor({ cursor: 'abc123', limit: 20 });
    expect(api.get).toHaveBeenCalledWith('/audit/logs?cursor=abc123&limit=20');
  });

  it('listLoginLogsCursor defaults limit to 50 when none is given', () => {
    const api = fakeApiClient();
    new AuditService(api as unknown as ApiClient).listLoginLogsCursor();
    expect(api.get).toHaveBeenCalledWith('/audit/login-logs?limit=50');
  });
});

describe('NotificationService cursor URL building (doc 12)', () => {
  it('listCursor defaults limit to 50 when none is given', () => {
    const api = fakeApiClient();
    new NotificationService(api as unknown as ApiClient).listCursor();
    expect(api.get).toHaveBeenCalledWith('/notifications?limit=50');
  });

  it('listCursor forwards an explicit cursor, limit, and filter', () => {
    const api = fakeApiClient();
    new NotificationService(api as unknown as ApiClient).listCursor({
      cursor: 'xyz789',
      limit: 25,
      unreadOnly: true,
    });
    expect(api.get).toHaveBeenCalledWith('/notifications?cursor=xyz789&limit=25&unreadOnly=true');
  });
});
