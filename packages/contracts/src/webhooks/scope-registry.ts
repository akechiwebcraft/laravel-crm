/**
 * API-key scope registry (doc 26).
 *
 * Each scope maps to the smallest set of permission keys a key holding that
 * scope may exercise.  The gateway resolves API-key principals by expanding
 * their scopes into this bounded set; the doc-02 guard then works unchanged —
 * it never needs to know whether the principal is a human session or a key.
 *
 * Read-only scopes can never mutate anything.  Write scopes include the
 * corresponding read permission so callers don't need both.
 */
export const API_KEY_SCOPE_PERMISSIONS: Record<string, readonly string[]> = {
  // CRM
  'crm:read': ['crm.lead.read', 'crm.contact.read', 'crm.company.read', 'crm.activity.read'],
  'crm:write': [
    'crm.lead.read', 'crm.lead.create', 'crm.lead.update', 'crm.lead.delete',
    'crm.contact.read', 'crm.contact.create', 'crm.contact.update', 'crm.contact.delete',
    'crm.company.read', 'crm.company.create', 'crm.company.update', 'crm.company.delete',
    'crm.activity.read', 'crm.activity.create',
  ],

  // Sales
  'sales:read': ['sales.read'],
  'sales:write': ['sales.read', 'sales.create', 'sales.update'],

  // Projects
  'projects:read': ['project.read'],
  'projects:write': ['project.read', 'project.create', 'project.update'],

  // Timesheets
  'timesheets:read': ['timesheet.read'],
  'timesheets:write': ['timesheet.read', 'timesheet.create', 'timesheet.update'],

  // Employees
  'employees:read': ['employee.read'],
  'employees:write': ['employee.read', 'employee.create', 'employee.update'],

  // Tasks
  'tasks:read': ['task.read'],
  'tasks:write': ['task.read', 'task.create', 'task.update'],

  // Billing
  'billing:read': ['billing.plan.read', 'billing.subscription.read', 'billing.invoice.read'],
  'billing:write': [
    'billing.plan.read', 'billing.subscription.read', 'billing.invoice.read',
    'billing.subscription.create', 'billing.subscription.update',
    'billing.invoice.create',
  ],

  // Reporting
  'reporting:read': ['reporting.report.read'],

  // Knowledge base
  'knowledge-base:read': ['knowledgebase.article.read'],
  'knowledge-base:write': ['knowledgebase.article.read', 'knowledgebase.article.create', 'knowledgebase.article.update'],

  // Notifications
  'notifications:read': ['notification.read'],

  // Webhooks management (so a key can register/manage its own webhooks)
  'webhooks:manage': ['apimanagement.webhook.read', 'apimanagement.webhook.create', 'apimanagement.webhook.update', 'apimanagement.webhook.delete'],

  // Platform-level (admin integrations)
  'platform:read': ['platform.config.read'],
  'platform:admin': [
    'platform.config.read', 'platform.config.manage',
    'platform.rbac.read',
    'platform.fields.read',
  ],
};

/** Expand a list of scopes into a deduplicated permission-key set. */
export function expandScopes(scopes: readonly string[]): string[] {
  const out = new Set<string>();
  for (const scope of scopes) {
    const perms = API_KEY_SCOPE_PERMISSIONS[scope];
    if (perms) {
      for (const p of perms) out.add(p);
    }
  }
  return [...out];
}

/** All valid scope names, for UI dropdowns and validation. */
export const VALID_API_KEY_SCOPES = Object.keys(API_KEY_SCOPE_PERMISSIONS) as (keyof typeof API_KEY_SCOPE_PERMISSIONS)[];
