#!/usr/bin/env node
/*
 * Idempotent demo/showcase seed for the local Docker Postgres stack.
 *
 * This intentionally uses psql inside the running `rocketcrm-postgres`
 * container instead of service Prisma seeds: some service seeds are TS-only in
 * runtime images, and this script needs to populate every database consistently
 * for live demos.
 */

import { spawnSync } from 'node:child_process';

const TENANT_ID = '00000000-0000-0000-0000-000000000001';
const ADMIN_ID = '00000000-0000-0000-0000-000000000101';
const ADMIN_EMAIL = 'admin@rocketcrm.local';
const PASSWORD_HASH = '$argon2id$v=19$m=19456,t=2,p=1$/3rQxXCGJ0kFCSyoMchpKw$juTRR6uZgRbsawidLIkI27SSM/jz5/ldJiQJ3dvHBnA';

const IDS = {
  employeeAdmin: '10000000-0000-0000-0000-000000000101',
  employeeAva: '10000000-0000-0000-0000-000000000102',
  employeeNoah: '10000000-0000-0000-0000-000000000103',
  employeeMia: '10000000-0000-0000-0000-000000000104',
  companyNimbus: '20000000-0000-0000-0000-000000000201',
  companyVertex: '20000000-0000-0000-0000-000000000202',
  contactLena: '21000000-0000-0000-0000-000000000201',
  contactMarco: '21000000-0000-0000-0000-000000000202',
  leadOrbit: '22000000-0000-0000-0000-000000000201',
  leadNorthstar: '22000000-0000-0000-0000-000000000202',
  crmActivityMeeting: '23000000-0000-0000-0000-000000000201',
  crmActivityTask: '23000000-0000-0000-0000-000000000202',
  auditLogin: '24000000-0000-0000-0000-000000000201',
  auditProject: '24000000-0000-0000-0000-000000000202',
  accessReview: '24000000-0000-0000-0000-000000000203',
  dsrRequest: '24000000-0000-0000-0000-000000000204',
  projectAtlas: '30000000-0000-0000-0000-000000000301',
  projectBeacon: '30000000-0000-0000-0000-000000000302',
  projectRequest: '30000000-0000-0000-0000-000000000399',
  projectTimelineDiscovery: '31000000-0000-0000-0000-000000000301',
  projectTimelinePilot: '31000000-0000-0000-0000-000000000302',
  projectComment: '31000000-0000-0000-0000-000000000303',
  dealNimbus: '40000000-0000-0000-0000-000000000401',
  dealVertex: '40000000-0000-0000-0000-000000000402',
  dealGovernanceApproval: '41000000-0000-0000-0000-000000000401',
  salesTarget: '41000000-0000-0000-0000-000000000402',
  timesheetWeek: '50000000-0000-0000-0000-000000000501',
  timesheetPending: '50000000-0000-0000-0000-000000000502',
  timesheetEntryAdmin: '51000000-0000-0000-0000-000000000501',
  timesheetEntryAva: '51000000-0000-0000-0000-000000000502',
  wbsAtlas: '60000000-0000-0000-0000-000000000601',
  wbsMilestonePilot: '61000000-0000-0000-0000-000000000601',
  wbsResourceAva: '61000000-0000-0000-0000-000000000602',
  wbsApprovalSubmitted: '61000000-0000-0000-0000-000000000603',
  taskEpic: '70000000-0000-0000-0000-000000000701',
  sprint: '70000000-0000-0000-0000-000000000702',
  taskKickoff: '70000000-0000-0000-0000-000000000711',
  taskRisk: '70000000-0000-0000-0000-000000000712',
  taskComment: '71000000-0000-0000-0000-000000000711',
  ticket: '80000000-0000-0000-0000-000000000801',
  helpTicketComment: '80000000-0000-0000-0000-000000000802',
  kbCategory: '81000000-0000-0000-0000-000000000801',
  subscription: '82000000-0000-0000-0000-000000000801',
  usageSeats: '82000000-0000-0000-0000-000000000802',
  usageApiCalls: '82000000-0000-0000-0000-000000000803',
  notificationWelcome: '83000000-0000-0000-0000-000000000801',
  mentionProject: '83000000-0000-0000-0000-000000000802',
  noteDemoFlow: '84000000-0000-0000-0000-000000000801',
  noteMention: '84000000-0000-0000-0000-000000000802',
  assistantSuggestionRisk: '84500000-0000-0000-0000-000000000801',
  assistantSuggestionEmail: '84500000-0000-0000-0000-000000000802',
  assistantConversationDemo: '84500000-0000-0000-0000-000000000803',
  savedViewLeads: '85000000-0000-0000-0000-000000000801',
  metadataLeadField: '85500000-0000-0000-0000-000000000801',
  metadataProjectField: '85500000-0000-0000-0000-000000000802',
  metadataLeadPicklist: '85500000-0000-0000-0000-000000000803',
  leaveRequestMia: '86000000-0000-0000-0000-000000000801',
  performanceGoalNoah: '87000000-0000-0000-0000-000000000801',
  requisitionConsultant: '88000000-0000-0000-0000-000000000801',
  candidateJordan: '88000000-0000-0000-0000-000000000802',
  announcementAtlas: '89000000-0000-0000-0000-000000000801',
  expenseNimbus: '89000000-0000-0000-0000-000000000802',
  reportDashboard: '90000000-0000-0000-0000-000000000901',
  reportPipeline: '90000000-0000-0000-0000-000000000902',
  dashboardWidgetPipeline: '90000000-0000-0000-0000-000000000903',
  reportDealReadModel: '90000000-0000-0000-0000-000000000904',
  releaseDemo: '90500000-0000-0000-0000-000000000901',
  releaseFeature: '90500000-0000-0000-0000-000000000902',
  deploymentProd: '90500000-0000-0000-0000-000000000903',
  workflowDefinition: '91000000-0000-0000-0000-000000000901',
  workflowVersion: '91000000-0000-0000-0000-000000000902',
  workflowInstance: '91000000-0000-0000-0000-000000000903',
  workflowStepRun: '91000000-0000-0000-0000-000000000904',
  workflowApproval: '91000000-0000-0000-0000-000000000905',
};

function sqlString(value) {
  return String(value).replace(/'/g, "''");
}

function runSql(db, sql) {
  const result = spawnSync(
    'docker',
    ['exec', '-i', 'rocketcrm-postgres', 'psql', '-U', 'rocketcrm', '-d', db, '-v', 'ON_ERROR_STOP=1'],
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  );
  if (result.status !== 0) {
    throw new Error(`Seed failed for ${db}\nSTDOUT:\n${result.stdout}\nSTDERR:\n${result.stderr}`);
  }
  process.stdout.write(result.stdout);
}

const common = `
create extension if not exists pgcrypto;
set client_min_messages to warning;
`;

const seeds = {
  tenant: `
${common}
insert into tenants (id, name, slug, status, created_at, updated_at)
values ('${TENANT_ID}', 'AKechi CRM Demo', 'demo', 'ACTIVE', now(), now())
on conflict (id) do update set name=excluded.name, slug=excluded.slug, status='ACTIVE', deleted_at=null, suspended_at=null, archived_at=null, updated_at=now();
insert into tenant_settings (id, tenant_id, locale, timezone, date_format, currency, custom, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', 'en', 'UTC', 'yyyy-MM-dd', 'USD', '{"demo":true}'::jsonb, now())
on conflict (tenant_id) do update set locale='en', timezone='UTC', currency='USD', custom=excluded.custom, updated_at=now();
insert into tenant_branding (id, tenant_id, primary_color, secondary_color, accent_color, email_from_name, email_from_email, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', '#2563eb', '#0f766e', '#f59e0b', 'AKechi CRM Demo', 'no-reply@rocketcrm.local', now())
on conflict (tenant_id) do update set primary_color=excluded.primary_color, secondary_color=excluded.secondary_color, accent_color=excluded.accent_color, email_from_name=excluded.email_from_name, email_from_email=excluded.email_from_email, updated_at=now();
insert into tenant_subscriptions (id, tenant_id, plan, status, seats, storage_quota_mb, current_period_end, created_at, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', 'ENTERPRISE', 'ACTIVE', 250, 102400, now() + interval '1 year', now(), now())
on conflict (tenant_id) do update set plan='ENTERPRISE', status='ACTIVE', seats=250, storage_quota_mb=102400, current_period_end=excluded.current_period_end, updated_at=now();
insert into tenant_domains (id, tenant_id, domain, is_primary, verified_at, created_at)
values (gen_random_uuid(), '${TENANT_ID}', 'demo.rocketcrm.local', true, now(), now())
on conflict (domain) do update set tenant_id='${TENANT_ID}', is_primary=true, verified_at=now();
insert into tenant_features (id, tenant_id, key, enabled, config, created_at, updated_at)
values
  (gen_random_uuid(), '${TENANT_ID}', 'module.assistant', true, '{}'::jsonb, now(), now()),
  (gen_random_uuid(), '${TENANT_ID}', 'module.hrms', true, '{}'::jsonb, now(), now()),
  (gen_random_uuid(), '${TENANT_ID}', 'module.workflow', true, '{}'::jsonb, now(), now())
on conflict (tenant_id, key) do update set enabled=true, config=excluded.config, updated_at=now();
insert into tenant_translations (id, tenant_id, locale, key, value, created_at, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', 'es', 'dashboard.welcome', 'Bienvenido a AKechi CRM Demo', now(), now())
on conflict (tenant_id, locale, key) do update set value=excluded.value, updated_at=now();
select 'tenant demo rows ready' as seeded;
`,

  identity: `
${common}
insert into users (id, "tenantId", email, "passwordHash", status, "emailVerifiedAt", "createdAt", "updatedAt")
values
  ('${ADMIN_ID}', '${TENANT_ID}', '${ADMIN_EMAIL}', '${PASSWORD_HASH}', 'ACTIVE', now(), now(), now()),
  ('${IDS.employeeAva}', '${TENANT_ID}', 'ava.kapoor@rocketcrm.local', '${PASSWORD_HASH}', 'ACTIVE', now(), now(), now()),
  ('${IDS.employeeNoah}', '${TENANT_ID}', 'noah.chen@rocketcrm.local', '${PASSWORD_HASH}', 'ACTIVE', now(), now(), now()),
  ('${IDS.employeeMia}', '${TENANT_ID}', 'mia.rivera@rocketcrm.local', '${PASSWORD_HASH}', 'ACTIVE', now(), now(), now())
on conflict ("tenantId", email) do update set "passwordHash"=excluded."passwordHash", status='ACTIVE', "emailVerifiedAt"=coalesce(users."emailVerifiedAt", now()), "deletedAt"=null, "updatedAt"=now();
insert into user_profiles (id, "userId", "firstName", "lastName", "displayName", phone, locale, timezone, "createdAt", "updatedAt")
values
  (gen_random_uuid(), '${ADMIN_ID}', 'Demo', 'Admin', 'Demo Admin', '+1 555 0100', 'en', 'UTC', now(), now()),
  (gen_random_uuid(), '${IDS.employeeAva}', 'Ava', 'Kapoor', 'Ava Kapoor', '+44 20 5555 0102', 'en', 'Europe/London', now(), now()),
  (gen_random_uuid(), '${IDS.employeeNoah}', 'Noah', 'Chen', 'Noah Chen', '+1 416 555 0103', 'en', 'America/Toronto', now(), now()),
  (gen_random_uuid(), '${IDS.employeeMia}', 'Mia', 'Rivera', 'Mia Rivera', '+1 512 555 0104', 'en', 'America/Chicago', now(), now())
on conflict ("userId") do update set "firstName"=excluded."firstName", "lastName"=excluded."lastName", "displayName"=excluded."displayName", phone=excluded.phone, locale=excluded.locale, timezone=excluded.timezone, "updatedAt"=now();
insert into password_policies (id, "tenantId", "minLength", "requireUppercase", "requireLowercase", "requireNumber", "requireSymbol", "reuseHistoryCount", "updatedBy", "createdAt", "updatedAt")
values (gen_random_uuid(), '${TENANT_ID}', 12, true, true, true, true, 5, '${ADMIN_ID}', now(), now())
on conflict ("tenantId") do update set "minLength"=12, "requireUppercase"=true, "requireLowercase"=true, "requireNumber"=true, "requireSymbol"=true, "reuseHistoryCount"=5, "updatedAt"=now();
insert into session_policies (id, "tenantId", "idleTimeoutSeconds", "warningSeconds", "absoluteSessionSeconds", "updatedBy", "createdAt", "updatedAt")
values (gen_random_uuid(), '${TENANT_ID}', 3600, 300, 28800, '${ADMIN_ID}', now(), now())
on conflict ("tenantId") do update set "idleTimeoutSeconds"=3600, "warningSeconds"=300, "absoluteSessionSeconds"=28800, "updatedAt"=now();
insert into invitations (id, "tenantId", email, "roleIds", "tokenHash", status, "invitedBy", "expiresAt", "createdAt", "updatedAt")
select gen_random_uuid(), '${TENANT_ID}', 'future.teammate@rocketcrm.local', array[]::uuid[], 'demo-token-hash', 'PENDING', '${ADMIN_ID}', now() + interval '14 days', now(), now()
where not exists (select 1 from invitations where "tenantId"='${TENANT_ID}' and email='future.teammate@rocketcrm.local' and status='PENDING');
select 'identity demo rows ready' as seeded;
`,

  authorization: `
${common}
insert into permission_groups (id, key, name, description, sort_order)
values (gen_random_uuid(), 'platform', 'Platform', 'Demo all-access platform group', 0)
on conflict (key) do update set name=excluded.name, description=excluded.description;
insert into permissions (id, key, module, resource, action, description, is_system, group_id, created_at, updated_at)
select gen_random_uuid(), '*', 'platform', '*', '*', 'Full demo access', true, pg.id, now(), now()
from permission_groups pg where pg.key='platform'
on conflict (key) do update set module=excluded.module, resource=excluded.resource, action=excluded.action, description=excluded.description, is_system=true, group_id=excluded.group_id, updated_at=now();
insert into roles (id, tenant_id, slug, name, description, is_system, created_at, updated_at)
values
  (gen_random_uuid(), '${TENANT_ID}', 'owner', 'Owner', 'Full demo workspace owner', true, now(), now()),
  (gen_random_uuid(), '${TENANT_ID}', 'manager', 'Manager', 'Demo manager login for reportee/team views', true, now(), now()),
  (gen_random_uuid(), '${TENANT_ID}', 'employee', 'Employee', 'Demo employee/reportee login', true, now(), now())
on conflict (tenant_id, slug) do update set name=excluded.name, description=excluded.description, is_system=true, deleted_at=null, updated_at=now();
insert into role_permissions (id, role_id, permission_id, created_at)
select gen_random_uuid(), r.id, p.id, now() from roles r join permissions p on p.key='*'
where r.tenant_id='${TENANT_ID}' and r.slug in ('owner', 'manager', 'employee')
on conflict (role_id, permission_id) do nothing;
insert into user_roles (id, tenant_id, user_id, role_id, scope_type, assigned_by, assigned_at)
select gen_random_uuid(), '${TENANT_ID}', '${ADMIN_ID}', r.id, 'GLOBAL', '${ADMIN_ID}', now() from roles r
where r.tenant_id='${TENANT_ID}' and r.slug='owner'
and not exists (select 1 from user_roles ur where ur.tenant_id='${TENANT_ID}' and ur.user_id='${ADMIN_ID}' and ur.role_id=r.id and ur.scope_type='GLOBAL' and ur.scope_id is null);
insert into user_roles (id, tenant_id, user_id, role_id, scope_type, assigned_by, assigned_at)
select gen_random_uuid(), '${TENANT_ID}', assignments.user_id, r.id, 'GLOBAL', '${ADMIN_ID}', now()
from (values
  ('${IDS.employeeAva}'::uuid, 'manager'),
  ('${IDS.employeeNoah}'::uuid, 'employee'),
  ('${IDS.employeeMia}'::uuid, 'employee')
) as assignments(user_id, role_slug)
join roles r on r.tenant_id='${TENANT_ID}' and r.slug=assignments.role_slug
where not exists (select 1 from user_roles ur where ur.tenant_id='${TENANT_ID}' and ur.user_id=assignments.user_id and ur.role_id=r.id and ur.scope_type='GLOBAL' and ur.scope_id is null);
insert into grant_versions (id, tenant_id, user_id, version, updated_at)
values
  (gen_random_uuid(), '${TENANT_ID}', '${ADMIN_ID}', 1, now()),
  (gen_random_uuid(), '${TENANT_ID}', '${IDS.employeeAva}', 1, now()),
  (gen_random_uuid(), '${TENANT_ID}', '${IDS.employeeNoah}', 1, now()),
  (gen_random_uuid(), '${TENANT_ID}', '${IDS.employeeMia}', 1, now())
on conflict (tenant_id, user_id) do update set version=grant_versions.version+1, updated_at=now();
select 'authorization demo rows ready' as seeded;
`,

  employee: `
${common}
insert into departments (id, tenant_id, name, sort_order, created_at) values
  (gen_random_uuid(), '${TENANT_ID}', 'Delivery', 1, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'Sales', 2, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'People Ops', 3, now())
on conflict (tenant_id, name) do update set sort_order=excluded.sort_order;
insert into employees (id, tenant_id, user_id, first_name, last_name, name, email, title, department, location, employment_type, status, manager_name, allocation_pct, availability_pct, billable, active_projects, rating, joined_at, created_at, updated_at)
values
  ('${IDS.employeeAdmin}', '${TENANT_ID}', '${ADMIN_ID}', 'Demo', 'Admin', 'Demo Admin', '${ADMIN_EMAIL}', 'VP Customer Operations', 'Delivery', 'New York', 'FULL_TIME', 'ACTIVE', null, 70, 30, true, 3, 4.8, now() - interval '4 years', now(), now()),
  ('${IDS.employeeAva}', '${TENANT_ID}', '${IDS.employeeAva}', 'Ava', 'Kapoor', 'Ava Kapoor', 'ava.kapoor@rocketcrm.local', 'Senior Project Manager', 'Delivery', 'London', 'FULL_TIME', 'ACTIVE', 'Demo Admin', 85, 15, true, 4, 4.6, now() - interval '2 years', now(), now()),
  ('${IDS.employeeNoah}', '${TENANT_ID}', '${IDS.employeeNoah}', 'Noah', 'Chen', 'Noah Chen', 'noah.chen@rocketcrm.local', 'CRM Consultant', 'Sales', 'Toronto', 'FULL_TIME', 'ACTIVE', 'Demo Admin', 65, 35, true, 2, 4.4, now() - interval '18 months', now(), now()),
  ('${IDS.employeeMia}', '${TENANT_ID}', '${IDS.employeeMia}', 'Mia', 'Rivera', 'Mia Rivera', 'mia.rivera@rocketcrm.local', 'People Partner', 'People Ops', 'Austin', 'FULL_TIME', 'ACTIVE', 'Demo Admin', 45, 55, false, 1, 4.7, now() - interval '3 years', now(), now())
on conflict (id) do update set user_id=excluded.user_id, first_name=excluded.first_name, last_name=excluded.last_name, name=excluded.name, email=excluded.email, title=excluded.title, department=excluded.department, manager_name=excluded.manager_name, allocation_pct=excluded.allocation_pct, availability_pct=excluded.availability_pct, active_projects=excluded.active_projects, rating=excluded.rating, deleted_at=null, updated_at=now();
insert into employee_skills (id, employee_id, tenant_id, name, level, created_at)
values
  (gen_random_uuid(), '${IDS.employeeAva}', '${TENANT_ID}', 'Program Management', 5, now()),
  (gen_random_uuid(), '${IDS.employeeNoah}', '${TENANT_ID}', 'CRM Discovery', 4, now()),
  (gen_random_uuid(), '${IDS.employeeMia}', '${TENANT_ID}', 'Employee Relations', 5, now())
on conflict (employee_id, name) do update set level=excluded.level;
insert into capacity_periods (id, tenant_id, period, label, demand, capacity, created_at)
values
  (gen_random_uuid(), '${TENANT_ID}', date_trunc('month', now()), 'This month', 8.5, 10.0, now()),
  (gen_random_uuid(), '${TENANT_ID}', date_trunc('month', now()) + interval '1 month', 'Next month', 9.2, 10.0, now())
on conflict (tenant_id, period) do update set label=excluded.label, demand=excluded.demand, capacity=excluded.capacity;
select 'employee demo rows ready' as seeded;
`,

  audit: `
${common}
insert into audit_logs (id, tenant_id, user_id, module, entity, entity_id, action, ip_address, user_agent, before_value, after_value, metadata, correlation_id, created_at)
values
  ('${IDS.auditLogin}', '${TENANT_ID}', '${ADMIN_ID}', 'identity', 'user', '${ADMIN_ID}', 'LOGIN', '127.0.0.1', 'AKechi CRM demo seed', null, '{"status":"success"}'::jsonb, '{"demo":true}'::jsonb, 'demo-login', now() - interval '2 hours'),
  ('${IDS.auditProject}', '${TENANT_ID}', '${ADMIN_ID}', 'project', 'project', '${IDS.projectAtlas}', 'UPDATE', '127.0.0.1', 'AKechi CRM demo seed', '{"progress":60}'::jsonb, '{"progress":68}'::jsonb, '{"demo":true}'::jsonb, 'demo-project-update', now() - interval '1 hour')
on conflict (id) do update set after_value=excluded.after_value, metadata=excluded.metadata;
insert into login_logs (id, tenant_id, user_id, email, action, success, ip_address, user_agent, reason, created_at)
select gen_random_uuid(), '${TENANT_ID}', '${ADMIN_ID}', '${ADMIN_EMAIL}', 'LOGIN', true, '127.0.0.1', 'AKechi CRM demo seed', null, now() - interval '2 hours'
where not exists (select 1 from login_logs where tenant_id='${TENANT_ID}' and user_id='${ADMIN_ID}' and email='${ADMIN_EMAIL}' and user_agent='AKechi CRM demo seed');
insert into data_retention_policies (id, tenant_id, data_class, retention_days, legal_hold_override, anonymize_on_expiry, created_by, created_at, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', 'audit_logs', 2555, true, false, '${ADMIN_ID}', now(), now())
on conflict (tenant_id, data_class) do update set retention_days=excluded.retention_days, legal_hold_override=true, anonymize_on_expiry=false, updated_at=now();
insert into access_reviews (id, tenant_id, period, status, reviewed_by, report_data, attested_at, created_at, updated_at)
values ('${IDS.accessReview}', '${TENANT_ID}', '2026-Q3', 'COMPLETED', '${ADMIN_ID}', '{"users":1,"roles":["owner"],"permissions":["*"]}'::jsonb, now() - interval '1 day', now(), now())
on conflict (id) do update set status='COMPLETED', report_data=excluded.report_data, attested_at=excluded.attested_at, updated_at=now();
insert into dsr_requests (id, tenant_id, type, status, subject_email, subject_name, verified_at, requested_at, sla_deadline, completed_at, export_bundle_key, created_by, metadata)
values ('${IDS.dsrRequest}', '${TENANT_ID}', 'EXPORT', 'COMPLETED', 'demo.subject@example.com', 'Demo Subject', now() - interval '3 days', now() - interval '4 days', now() + interval '26 days', now() - interval '2 days', 'exports/demo-dsr.zip', '${ADMIN_ID}', '{"demo":true}'::jsonb)
on conflict (id) do update set status='COMPLETED', completed_at=excluded.completed_at, export_bundle_key=excluded.export_bundle_key;
insert into consent_records (id, tenant_id, email, source, version, granted, ip_address, user_agent, metadata, created_at)
select gen_random_uuid(), '${TENANT_ID}', 'demo.subject@example.com', 'TERMS_ACCEPTANCE', '2026.1', true, '127.0.0.1', 'AKechi CRM demo seed', '{"demo":true}'::jsonb, now() - interval '30 days'
where not exists (select 1 from consent_records where tenant_id='${TENANT_ID}' and email='demo.subject@example.com' and source='TERMS_ACCEPTANCE' and version='2026.1');
select 'audit demo rows ready' as seeded;
`,

  crm: `
${common}
delete from crm_activities
where tenant_id='${TENANT_ID}'
  and subject in ('Executive discovery completed', 'Send renewal proposal')
  and id not in ('${IDS.crmActivityMeeting}', '${IDS.crmActivityTask}');
insert into companies (id, tenant_id, name, domain, website, industry, size, location, owner_name, status, annual_revenue, currency, tags, created_by, created_at, updated_at)
values
  ('${IDS.companyNimbus}', '${TENANT_ID}', 'Nimbus Retail Group', 'nimbus.example', 'https://nimbus.example', 'Retail', '501-1000', 'Chicago', 'Noah Chen', 'CUSTOMER', 12500000, 'USD', array['strategic','expansion'], '${ADMIN_ID}', now() - interval '80 days', now()),
  ('${IDS.companyVertex}', '${TENANT_ID}', 'Vertex Manufacturing', 'vertex.example', 'https://vertex.example', 'Manufacturing', '201-500', 'Detroit', 'Noah Chen', 'PROSPECT', 8700000, 'USD', array['pipeline'], '${ADMIN_ID}', now() - interval '25 days', now())
on conflict (id) do update set name=excluded.name, status=excluded.status, annual_revenue=excluded.annual_revenue, tags=excluded.tags, deleted_at=null, updated_at=now();
insert into contacts (id, tenant_id, first_name, last_name, name, email, phone, title, company, company_id, owner_name, status, tags, last_activity_at, created_by, created_at, updated_at)
values
  ('${IDS.contactLena}', '${TENANT_ID}', 'Lena', 'Morris', 'Lena Morris', 'lena.morris@nimbus.example', '+1 555 0133', 'Chief Revenue Officer', 'Nimbus Retail Group', '${IDS.companyNimbus}', 'Noah Chen', 'ACTIVE', array['executive','renewal'], now() - interval '2 days', '${ADMIN_ID}', now() - interval '70 days', now()),
  ('${IDS.contactMarco}', '${TENANT_ID}', 'Marco', 'Silva', 'Marco Silva', 'marco.silva@vertex.example', '+1 555 0177', 'VP Operations', 'Vertex Manufacturing', '${IDS.companyVertex}', 'Noah Chen', 'LEAD', array['operations'], now() - interval '1 day', '${ADMIN_ID}', now() - interval '20 days', now())
on conflict (id) do update set name=excluded.name, status=excluded.status, tags=excluded.tags, deleted_at=null, updated_at=now();
insert into leads (id, tenant_id, name, company, title, email, phone, status, source, owner_name, score, value, currency, tags, last_activity_at, created_by, created_at, updated_at, custom_fields)
values
  ('${IDS.leadOrbit}', '${TENANT_ID}', 'Priya Raman', 'Orbit Health', 'COO', 'priya.raman@orbit.example', '+1 555 0188', 'QUALIFIED', 'event', 'Noah Chen', 88, 180000, 'USD', array['healthcare','hot'], now() - interval '5 hours', '${ADMIN_ID}', now() - interval '10 days', now(), '{"region":"NA","demoFit":"high"}'::jsonb),
  ('${IDS.leadNorthstar}', '${TENANT_ID}', 'Ethan Blake', 'Northstar Logistics', 'Director IT', 'ethan.blake@northstar.example', '+1 555 0199', 'CONTACTED', 'referral', 'Noah Chen', 71, 95000, 'USD', array['logistics'], now() - interval '1 day', '${ADMIN_ID}', now() - interval '4 days', now(), '{"region":"EU"}'::jsonb)
on conflict (id) do update set status=excluded.status, score=excluded.score, value=excluded.value, tags=excluded.tags, custom_fields=excluded.custom_fields, deleted_at=null, updated_at=now();
insert into crm_activities (id, tenant_id, type, subject, detail, direction, status, owner_name, related_type, related_id, related_name, due_date, created_by, created_at)
values
  ('${IDS.crmActivityMeeting}', '${TENANT_ID}', 'MEETING', 'Executive discovery completed', 'Mapped rollout goals and integration timeline.', 'outbound', 'done', 'Noah Chen', 'lead', '${IDS.leadOrbit}', 'Priya Raman', now() - interval '1 day', '${ADMIN_ID}', now() - interval '1 day'),
  ('${IDS.crmActivityTask}', '${TENANT_ID}', 'TASK', 'Send renewal proposal', 'Package enterprise renewal with support add-on.', 'outbound', 'open', 'Noah Chen', 'company', '${IDS.companyNimbus}', 'Nimbus Retail Group', now() + interval '2 days', '${ADMIN_ID}', now())
on conflict (id) do update set status=excluded.status, due_date=excluded.due_date;
select 'crm demo rows ready' as seeded;
`,

  project: `
${common}
delete from project_comments
where project_id='${IDS.projectAtlas}' and body='<p>Demo note: integration workshop is ready for review.</p>' and id <> '${IDS.projectComment}';
delete from project_timelines
where project_id='${IDS.projectAtlas}' and title in ('Discovery complete', 'Pilot launch') and id not in ('${IDS.projectTimelineDiscovery}', '${IDS.projectTimelinePilot}');
insert into project_statuses (id, tenant_id, key, label, color, sort_order, is_default, created_at)
values
  (gen_random_uuid(), '${TENANT_ID}', 'active', 'Active', '#16a34a', 1, true, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'at-risk', 'At Risk', '#f97316', 2, false, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'completed', 'Completed', '#64748b', 3, false, now())
on conflict (tenant_id, key) do update set label=excluded.label, color=excluded.color, sort_order=excluded.sort_order;
insert into projects (id, tenant_id, name, code, client, description, status, priority, progress, budget, currency, start_date, due_date, is_internal, created_by, created_at, updated_at)
values
  ('${IDS.projectAtlas}', '${TENANT_ID}', 'Atlas CRM Rollout', 'ATLAS', 'Nimbus Retail Group', 'Enterprise CRM rollout with phased sales and service launch.', 'ACTIVE', 'HIGH', 68, 420000, 'USD', current_date - interval '45 days', current_date + interval '60 days', false, '${ADMIN_ID}', now() - interval '45 days', now()),
  ('${IDS.projectBeacon}', '${TENANT_ID}', 'Beacon Employee Experience', 'BEACON', 'Internal', 'Internal HRMS and engagement transformation showcase.', 'ACTIVE', 'MEDIUM', 42, 160000, 'USD', current_date - interval '20 days', current_date + interval '90 days', true, '${ADMIN_ID}', now() - interval '20 days', now())
on conflict (id) do update set name=excluded.name, status=excluded.status, priority=excluded.priority, progress=excluded.progress, deleted_at=null, updated_at=now();
insert into project_members (id, project_id, tenant_id, user_id, name, email, role, avatar_url, created_at)
values
  (gen_random_uuid(), '${IDS.projectAtlas}', '${TENANT_ID}', '${ADMIN_ID}', 'Demo Admin', '${ADMIN_EMAIL}', 'OWNER', null, now()),
  (gen_random_uuid(), '${IDS.projectAtlas}', '${TENANT_ID}', '${IDS.employeeAva}', 'Ava Kapoor', 'ava.kapoor@rocketcrm.local', 'MANAGER', null, now()),
  (gen_random_uuid(), '${IDS.projectAtlas}', '${TENANT_ID}', '${IDS.employeeNoah}', 'Noah Chen', 'noah.chen@rocketcrm.local', 'MEMBER', null, now())
on conflict do nothing;
insert into project_timelines (id, project_id, tenant_id, title, description, type, date, status, created_at)
values
  ('${IDS.projectTimelineDiscovery}', '${IDS.projectAtlas}', '${TENANT_ID}', 'Discovery complete', 'Stakeholder interviews and solution scope approved.', 'milestone', current_date - interval '20 days', 'done', now()),
  ('${IDS.projectTimelinePilot}', '${IDS.projectAtlas}', '${TENANT_ID}', 'Pilot launch', 'Launch pilot for two regional sales teams.', 'milestone', current_date + interval '14 days', 'open', now())
on conflict (id) do update set title=excluded.title, description=excluded.description, date=excluded.date, status=excluded.status;
insert into project_comments (id, project_id, tenant_id, author_id, author_name, body, body_json, reactions, created_at, updated_at)
values ('${IDS.projectComment}', '${IDS.projectAtlas}', '${TENANT_ID}', '${ADMIN_ID}', 'Demo Admin', '<p>Demo note: integration workshop is ready for review.</p>', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Demo note: integration workshop is ready for review."}]}]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do update set body=excluded.body, body_json=excluded.body_json, updated_at=now();
insert into project_requests (id, tenant_id, title, description, status, priority, department, requested_by_id, requested_by, budget, currency, created_at, updated_at)
values ('${IDS.projectRequest}', '${TENANT_ID}', 'Customer Success Playbook', 'Create a repeatable onboarding playbook for enterprise customers.', 'SUBMITTED', 'HIGH', 'Customer Success', '${ADMIN_ID}', 'Demo Admin', 75000, 'USD', now() - interval '3 days', now())
on conflict (id) do update set status='SUBMITTED', priority='HIGH', updated_at=now();
select 'project demo rows ready' as seeded;
`,

  sales: `
${common}
delete from deal_governance_approvals
where tenant_id='${TENANT_ID}' and stage='Finance review' and approver_id='${ADMIN_ID}' and id <> '${IDS.dealGovernanceApproval}';
insert into deal_stages (id, tenant_id, key, label, probability, color, sort_order, is_won, is_lost, created_at)
values
  (gen_random_uuid(), '${TENANT_ID}', 'discovery', 'Discovery', 25, '#38bdf8', 1, false, false, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'proposal', 'Proposal', 55, '#a78bfa', 2, false, false, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'negotiation', 'Negotiation', 75, '#f59e0b', 3, false, false, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'won', 'Won', 100, '#22c55e', 4, true, false, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'lost', 'Lost', 0, '#64748b', 5, false, true, now())
on conflict (tenant_id, key) do update set label=excluded.label, probability=excluded.probability, color=excluded.color, sort_order=excluded.sort_order, is_won=excluded.is_won, is_lost=excluded.is_lost;
insert into deals (id, tenant_id, name, account, contact_name, stage, status, amount, currency, probability, owner_id, owner_name, source, expected_close_date, created_by, created_at, updated_at)
values
  ('${IDS.dealNimbus}', '${TENANT_ID}', 'Nimbus Enterprise Renewal', 'Nimbus Retail Group', 'Lena Morris', 'proposal', 'OPEN', 420000, 'USD', 55, '${ADMIN_ID}', 'Noah Chen', 'renewal', current_date + interval '25 days', '${ADMIN_ID}', now() - interval '30 days', now()),
  ('${IDS.dealVertex}', '${TENANT_ID}', 'Vertex Manufacturing Pilot', 'Vertex Manufacturing', 'Marco Silva', 'discovery', 'OPEN', 185000, 'USD', 25, '${ADMIN_ID}', 'Noah Chen', 'partner', current_date + interval '50 days', '${ADMIN_ID}', now() - interval '9 days', now())
on conflict (id) do update set stage=excluded.stage, status=excluded.status, amount=excluded.amount, probability=excluded.probability, deleted_at=null, updated_at=now();
insert into deal_governance (id, deal_id, tenant_id, contract_value, currency, cost, margin, margin_amount, payment_terms, discount_pct, workflow_status, updated_at)
values (gen_random_uuid(), '${IDS.dealNimbus}', '${TENANT_ID}', 420000, 'USD', 210000, 50, 210000, 'Net 30', 8, 'IN_REVIEW', now())
on conflict (deal_id) do update set contract_value=excluded.contract_value, cost=excluded.cost, margin=excluded.margin, margin_amount=excluded.margin_amount, workflow_status='IN_REVIEW', updated_at=now();
insert into deal_governance_approvals (id, governance_id, tenant_id, stage, approver_id, approver_name, status, note, sort_order, created_at)
select '${IDS.dealGovernanceApproval}', dg.id, '${TENANT_ID}', 'Finance review', '${ADMIN_ID}', 'Demo Admin', 'PENDING', 'Validate margin before close.', 1, now()
from deal_governance dg where dg.deal_id='${IDS.dealNimbus}'
on conflict (id) do update set status='PENDING', note=excluded.note, decided_at=null;
insert into sales_targets (id, tenant_id, period, label, quota, target, currency, created_at)
values ('${IDS.salesTarget}', '${TENANT_ID}', date_trunc('month', now()), 'Q3 Enterprise Pipeline', 750000, 1000000, 'USD', now())
on conflict (tenant_id, period) do update set label=excluded.label, quota=excluded.quota, target=excluded.target, currency=excluded.currency;
select 'sales demo rows ready' as seeded;
`,

  timesheet: `
${common}
delete from timesheet_entries
where tenant_id='${TENANT_ID}'
  and task_name in ('Executive workshop', 'Pilot planning')
  and id not in ('${IDS.timesheetEntryAdmin}', '${IDS.timesheetEntryAva}');
insert into timesheet_settings (id, tenant_id, target_hours_per_week, lock_after_days, auto_submit, custom, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', 40, 7, false, '{"demo":true}'::jsonb, now())
on conflict (tenant_id) do update set target_hours_per_week=40, lock_after_days=7, auto_submit=false, updated_at=now();
insert into timesheet_statuses (id, tenant_id, key, label, color, sort_order, is_default, created_at)
values
  (gen_random_uuid(), '${TENANT_ID}', 'draft', 'Draft', '#94a3b8', 1, true, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'submitted', 'Submitted', '#f59e0b', 2, false, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'approved', 'Approved', '#16a34a', 3, false, now())
on conflict (tenant_id, key) do update set label=excluded.label, color=excluded.color, sort_order=excluded.sort_order;
insert into timesheet_periods (id, tenant_id, label, period_start, period_end, locked, created_at)
values (gen_random_uuid(), '${TENANT_ID}', 'Current Week', date_trunc('week', now())::date, (date_trunc('week', now()) + interval '6 days')::date, false, now())
on conflict (tenant_id, period_start) do update set label='Current Week', period_end=excluded.period_end, locked=false;
insert into timesheets (id, tenant_id, user_id, owner_name, period_start, period_end, status, total_hours, billable_hours, target_hours, submitted_at, created_by, created_at, updated_at)
values
  ('${IDS.timesheetWeek}', '${TENANT_ID}', '${ADMIN_ID}', 'Demo Admin', date_trunc('week', now())::date, (date_trunc('week', now()) + interval '6 days')::date, 'APPROVED', 40, 34, 40, now() - interval '2 days', '${ADMIN_ID}', now() - interval '7 days', now()),
  ('${IDS.timesheetPending}', '${TENANT_ID}', '${IDS.employeeAva}', 'Ava Kapoor', date_trunc('week', now())::date, (date_trunc('week', now()) + interval '6 days')::date, 'SUBMITTED', 38, 32, 40, now() - interval '1 day', '${ADMIN_ID}', now() - interval '7 days', now())
on conflict (id) do update set status=excluded.status, total_hours=excluded.total_hours, billable_hours=excluded.billable_hours, updated_at=now();
insert into timesheet_entries (id, timesheet_id, tenant_id, user_id, date, project_id, project_name, task_name, hours, billable, note, created_at, updated_at)
values
  ('${IDS.timesheetEntryAdmin}', '${IDS.timesheetWeek}', '${TENANT_ID}', '${ADMIN_ID}', current_date - interval '2 days', '${IDS.projectAtlas}', 'Atlas CRM Rollout', 'Executive workshop', 8, true, 'Discovery and stakeholder alignment', now(), now()),
  ('${IDS.timesheetEntryAva}', '${IDS.timesheetPending}', '${TENANT_ID}', '${IDS.employeeAva}', current_date - interval '1 day', '${IDS.projectAtlas}', 'Atlas CRM Rollout', 'Pilot planning', 7.5, true, 'Prepared pilot rollout plan', now(), now())
on conflict (id) do update set date=excluded.date, hours=excluded.hours, billable=excluded.billable, note=excluded.note, updated_at=now();
select 'timesheet demo rows ready' as seeded;
`,

  task: `
${common}
delete from task_comments
where task_id='${IDS.taskKickoff}' and body='<p>Use this task to show rich comments and mentions.</p>' and id <> '${IDS.taskComment}';
insert into task_statuses (id, tenant_id, key, name, sort_order, is_done, created_at)
values
  (gen_random_uuid(), '${TENANT_ID}', 'todo', 'To Do', 1, false, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'in_progress', 'In Progress', 2, false, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'done', 'Done', 3, true, now())
on conflict (tenant_id, key) do update set name=excluded.name, sort_order=excluded.sort_order, is_done=excluded.is_done;
insert into epics (id, tenant_id, project_id, key, name, status, progress, created_at, updated_at)
values ('${IDS.taskEpic}', '${TENANT_ID}', '${IDS.projectAtlas}', 'ATLAS-E1', 'Atlas Pilot Launch', 'ACTIVE', 55, now(), now())
on conflict (id) do update set status='ACTIVE', progress=55, updated_at=now();
insert into sprints (id, tenant_id, project_id, name, goal, status, start_date, end_date, created_at, updated_at)
values ('${IDS.sprint}', '${TENANT_ID}', '${IDS.projectAtlas}', 'Sprint 3', 'Pilot launch readiness', 'ACTIVE', current_date - interval '3 days', current_date + interval '11 days', now(), now())
on conflict (id) do update set status='ACTIVE', updated_at=now();
insert into tasks (id, tenant_id, key, title, description, type, status, priority, assignee_id, assignee_name, project_id, sprint_id, epic_id, story_points, position, due_date, created_at, updated_at)
values
  ('${IDS.taskKickoff}', '${TENANT_ID}', 'ATLAS-101', 'Configure Nimbus sales pipeline', 'Set up sales stages, fields, and dashboards for pilot team.', 'STORY', 'in_progress', 'HIGH', '${IDS.employeeNoah}', 'Noah Chen', '${IDS.projectAtlas}', '${IDS.sprint}', '${IDS.taskEpic}', 8, 1, current_date + interval '5 days', now(), now()),
  ('${IDS.taskRisk}', '${TENANT_ID}', 'ATLAS-102', 'Resolve integration risk', 'Confirm ERP data sync assumptions before pilot launch.', 'TASK', 'todo', 'MEDIUM', '${IDS.employeeAva}', 'Ava Kapoor', '${IDS.projectAtlas}', '${IDS.sprint}', '${IDS.taskEpic}', 5, 2, current_date + interval '8 days', now(), now())
on conflict (id) do update set status=excluded.status, priority=excluded.priority, assignee_name=excluded.assignee_name, updated_at=now();
insert into task_comments (id, task_id, tenant_id, author_id, author_name, body, body_json, reactions, created_at)
values ('${IDS.taskComment}', '${IDS.taskKickoff}', '${TENANT_ID}', '${ADMIN_ID}', 'Demo Admin', '<p>Use this task to show rich comments and mentions.</p>', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Use this task to show rich comments and mentions."}]}]}'::jsonb, '{}'::jsonb, now())
on conflict (id) do update set body=excluded.body, body_json=excluded.body_json;
select 'task demo rows ready' as seeded;
`,

  wbs: `
${common}
delete from wbs_approvals
where plan_id='${IDS.wbsAtlas}' and action='SUBMITTED' and note='Ready for stakeholder approval.' and id <> '${IDS.wbsApprovalSubmitted}';
delete from wbs_resources
where plan_id='${IDS.wbsAtlas}' and name='Ava Kapoor' and role='Project Manager' and id <> '${IDS.wbsResourceAva}';
delete from wbs_milestones
where plan_id='${IDS.wbsAtlas}' and name='Pilot Launch' and id <> '${IDS.wbsMilestonePilot}';
insert into wbs_plans (id, tenant_id, project_id, project_name, name, status, version, total_cost, total_hours, currency, start_date, end_date, submitted_by, submitted_at, created_by, created_at, updated_at)
values ('${IDS.wbsAtlas}', '${TENANT_ID}', '${IDS.projectAtlas}', 'Atlas CRM Rollout', 'Atlas Implementation WBS', 'IN_REVIEW', '2', 245000, 1260, 'USD', current_date - interval '30 days', current_date + interval '60 days', '${IDS.employeeAva}', now() - interval '1 day', '${ADMIN_ID}', now() - interval '15 days', now())
on conflict (id) do update set status='IN_REVIEW', total_cost=245000, total_hours=1260, updated_at=now();
insert into wbs_milestones (id, plan_id, tenant_id, name, status, due_date, progress, sort_order, created_at)
values ('${IDS.wbsMilestonePilot}', '${IDS.wbsAtlas}', '${TENANT_ID}', 'Pilot Launch', 'IN_PROGRESS', current_date + interval '21 days', 55, 1, now())
on conflict (id) do update set status=excluded.status, due_date=excluded.due_date, progress=excluded.progress;
insert into wbs_resources (id, plan_id, tenant_id, name, role, allocation_pct, hours, cost, created_at)
values ('${IDS.wbsResourceAva}', '${IDS.wbsAtlas}', '${TENANT_ID}', 'Ava Kapoor', 'Project Manager', 60, 320, 64000, now())
on conflict (id) do update set allocation_pct=excluded.allocation_pct, hours=excluded.hours, cost=excluded.cost;
insert into wbs_approvals (id, plan_id, tenant_id, action, actor_id, actor_name, note, created_at)
values ('${IDS.wbsApprovalSubmitted}', '${IDS.wbsAtlas}', '${TENANT_ID}', 'SUBMITTED', '${IDS.employeeAva}', 'Ava Kapoor', 'Ready for stakeholder approval.', now() - interval '1 day')
on conflict (id) do update set note=excluded.note;
select 'wbs demo rows ready' as seeded;
`,

  help: `
${common}
delete from help_ticket_comments
where ticket_id='${IDS.ticket}' and body='<p>Customer asked for ERP sync prerequisites.</p>' and id <> '${IDS.helpTicketComment}';
insert into help_categories (id, tenant_id, name, sort_order, created_at)
values (gen_random_uuid(), '${TENANT_ID}', 'Onboarding', 1, now()), (gen_random_uuid(), '${TENANT_ID}', 'Integrations', 2, now())
on conflict (tenant_id, name) do update set sort_order=excluded.sort_order;
insert into help_articles (id, tenant_id, title, slug, category, body, published, views, created_at, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', 'Prepare for a CRM rollout', 'prepare-crm-rollout', 'Onboarding', '<p>Use this guide during the demo to show knowledge content.</p>', true, 42, now(), now())
on conflict (tenant_id, slug) do update set title=excluded.title, body=excluded.body, published=true, updated_at=now();
insert into help_tickets (id, tenant_id, user_id, subject, body, status, priority, category, assignee_id, assignee_name, created_at, updated_at)
values ('${IDS.ticket}', '${TENANT_ID}', '${ADMIN_ID}', 'Need integration checklist for pilot', 'Can you confirm the integration checklist before the Nimbus pilot?', 'OPEN', 'HIGH', 'Integrations', '${IDS.employeeAva}', 'Ava Kapoor', now() - interval '2 days', now())
on conflict (id) do update set status='OPEN', priority='HIGH', updated_at=now();
insert into help_ticket_comments (id, ticket_id, tenant_id, author_id, author_name, body, internal, body_json, reactions, source, created_at)
values ('${IDS.helpTicketComment}', '${IDS.ticket}', '${TENANT_ID}', '${ADMIN_ID}', 'Demo Admin', '<p>Customer asked for ERP sync prerequisites.</p>', false, '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Customer asked for ERP sync prerequisites."}]}]}'::jsonb, '{}'::jsonb, 'web', now())
on conflict (id) do update set body=excluded.body, body_json=excluded.body_json;
select 'help demo rows ready' as seeded;
`,

  billing: `
${common}
delete from usage_records
where customer_tenant_id='${TENANT_ID}'
  and type in ('SEATS', 'API_CALLS')
  and period_start=date_trunc('month', now())
  and id not in ('${IDS.usageSeats}', '${IDS.usageApiCalls}');
insert into plans (id, code, name, description, tier, interval, price_cents, currency, features, seats, trial_days, is_public, status, sort_order, created_by, created_at, updated_at)
values (gen_random_uuid(), 'enterprise-annual-demo', 'Enterprise Annual', 'Full AKechi CRM enterprise plan for demos.', 'ENTERPRISE', 'YEAR', 1200000, 'USD', array['CRM','Projects','HRMS','Workflow','Reporting'], 250, 14, true, 'ACTIVE', 1, '${ADMIN_ID}', now(), now())
on conflict (code) do update set name=excluded.name, price_cents=excluded.price_cents, features=excluded.features, status='ACTIVE', deleted_at=null, updated_at=now();
insert into subscriptions (id, customer_tenant_id, customer_name, plan_id, plan_code, status, quantity, currency, current_period_start, current_period_end, started_at, created_by, created_at, updated_at)
select '${IDS.subscription}', '${TENANT_ID}', 'AKechi CRM Demo', p.id, p.code, 'ACTIVE', 1, 'USD', date_trunc('month', now()), date_trunc('month', now()) + interval '1 year', now() - interval '30 days', '${ADMIN_ID}', now(), now()
from plans p where p.code='enterprise-annual-demo'
on conflict (id) do update set status='ACTIVE', current_period_start=excluded.current_period_start, current_period_end=excluded.current_period_end, updated_at=now();
insert into invoices (id, number, customer_tenant_id, customer_name, subscription_id, status, currency, subtotal_cents, tax_cents, total_cents, amount_paid_cents, line_items, period_start, period_end, issued_at, due_at, paid_at, created_by, created_at, updated_at)
select gen_random_uuid(), 'INV-DEMO-2026-001', '${TENANT_ID}', 'AKechi CRM Demo', s.id, 'PAID', 'USD', 100000, 8000, 108000, 108000, '[{"description":"Enterprise annual subscription","quantity":1,"unitCents":100000,"amountCents":100000}]'::jsonb, date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', now() - interval '10 days', now() + interval '20 days', now() - interval '8 days', '${ADMIN_ID}', now(), now()
from subscriptions s where s.customer_tenant_id='${TENANT_ID}' limit 1
on conflict (number) do update set subscription_id=excluded.subscription_id, status='PAID', amount_paid_cents=excluded.amount_paid_cents, paid_at=excluded.paid_at, updated_at=now();
delete from subscriptions s
where s.customer_tenant_id='${TENANT_ID}' and s.plan_code='enterprise-annual-demo' and s.id <> '${IDS.subscription}'
  and not exists (select 1 from invoices i where i.subscription_id=s.id);
insert into usage_records (id, customer_tenant_id, type, quantity, period_start, period_end, recorded_at)
values
  ('${IDS.usageSeats}', '${TENANT_ID}', 'SEATS', 42, date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', now()),
  ('${IDS.usageApiCalls}', '${TENANT_ID}', 'API_CALLS', 18420, date_trunc('month', now()), date_trunc('month', now()) + interval '1 month', now())
on conflict (id) do update set quantity=excluded.quantity, period_start=excluded.period_start, period_end=excluded.period_end, recorded_at=now();
select 'billing demo rows ready' as seeded;
`,

  featureflags: `
${common}
insert into feature_flags (id, key, name, description, type, enabled, rollout_percentage, status, category, tags, created_by, updated_by, created_at, updated_at)
values
  (gen_random_uuid(), 'module.assistant', 'AI Assistant', 'Enable the AI assistant module.', 'BOOLEAN', true, 100, 'ACTIVE', 'modules', array['demo'], '${ADMIN_ID}', '${ADMIN_ID}', now(), now()),
  (gen_random_uuid(), 'module.workflow', 'Workflow Engine', 'Enable workflow designer and approvals.', 'BOOLEAN', true, 100, 'ACTIVE', 'modules', array['demo'], '${ADMIN_ID}', '${ADMIN_ID}', now(), now()),
  (gen_random_uuid(), 'module.hrms', 'HRMS Suite', 'Enable HRMS module set.', 'BOOLEAN', true, 100, 'ACTIVE', 'modules', array['demo'], '${ADMIN_ID}', '${ADMIN_ID}', now(), now())
on conflict (key) do update set enabled=true, rollout_percentage=100, status='ACTIVE', deleted_at=null, updated_by='${ADMIN_ID}', updated_at=now();
insert into flag_overrides (id, flag_id, tenant_id, enabled, created_at, updated_at)
select gen_random_uuid(), id, '${TENANT_ID}', true, now(), now() from feature_flags where key in ('module.assistant','module.workflow','module.hrms')
on conflict (flag_id, tenant_id) do update set enabled=true, updated_at=now();
insert into licenses (id, key, customer_tenant_id, customer_name, type, status, product, seats, features, issued_at, expires_at, notes, created_by, created_at, updated_at)
values (gen_random_uuid(), 'LIC-DEMO-ENTERPRISE', '${TENANT_ID}', 'AKechi CRM Demo', 'ENTERPRISE', 'ACTIVE', 'AKechi CRM Suite', 250, array['CRM','PSA','HRMS','Workflow','AI'], now() - interval '30 days', now() + interval '365 days', 'Seeded demo license', '${ADMIN_ID}', now(), now())
on conflict (key) do update set status='ACTIVE', seats=250, features=excluded.features, expires_at=excluded.expires_at, updated_at=now();
select 'feature flag demo rows ready' as seeded;
`,

  notification: `
${common}
delete from mentions
where tenant_id='${TENANT_ID}' and source_type='project.project' and source_id='${IDS.projectAtlas}' and mentioned_user_id='${ADMIN_ID}' and id <> '${IDS.mentionProject}';
delete from notifications
where tenant_id='${TENANT_ID}' and user_id='${ADMIN_ID}' and template_key='demo.welcome' and id <> '${IDS.notificationWelcome}';
insert into notification_templates (id, key, channel, locale, subject, body, created_at, updated_at)
values
  (gen_random_uuid(), 'demo.welcome', 'IN_APP', 'en', 'Welcome to AKechi CRM Demo', 'Your demo workspace is ready with seeded showcase data.', now(), now()),
  (gen_random_uuid(), 'mention.created', 'IN_APP', 'en', 'You were mentioned', '{{actorName}} mentioned you in {{sourceType}}.', now(), now())
on conflict (key, channel, locale) do update set subject=excluded.subject, body=excluded.body, updated_at=now();
insert into notifications (id, tenant_id, user_id, channel, "to", template_key, subject, body, data, status, attempts, max_attempts, sent_at, created_at, updated_at)
values ('${IDS.notificationWelcome}', '${TENANT_ID}', '${ADMIN_ID}', 'IN_APP', '${ADMIN_EMAIL}', 'demo.welcome', 'Welcome to AKechi CRM Demo', 'Your demo workspace is ready with seeded showcase data.', '{"href":"/dashboard"}'::jsonb, 'SENT', 1, 3, now(), now(), now())
on conflict (id) do update set status='SENT', body=excluded.body, data=excluded.data, updated_at=now();
insert into mentions (id, tenant_id, mentioned_user_id, actor_id, actor_name, source_type, source_id, deep_link, permission_key, read, created_at)
values ('${IDS.mentionProject}', '${TENANT_ID}', '${ADMIN_ID}', '${IDS.employeeAva}', 'Ava Kapoor', 'project.project', '${IDS.projectAtlas}', '/projects/${IDS.projectAtlas}', 'project.read', false, now())
on conflict (id) do update set deep_link=excluded.deep_link, read=false;
select 'notification demo rows ready' as seeded;
`,

  ops: `
${common}
delete from notes
where tenant_id='${TENANT_ID}' and user_id='${ADMIN_ID}'
  and text in ('Demo flow: dashboard → CRM → project → approvals → reporting.', 'Mention @Ava when showing collaborative comments.')
  and id not in ('${IDS.noteDemoFlow}', '${IDS.noteMention}');
insert into jobs (id, name, slug, description, schedule, queue, status, last_run_at, last_status, created_by, created_at, updated_at)
values
  (gen_random_uuid(), 'Digest notification flush', 'digest-notification-flush', 'Sends scheduled notification digests.', '0 8 * * *', 'notifications', 'ENABLED', now() - interval '1 hour', 'SUCCEEDED', '${ADMIN_ID}', now(), now()),
  (gen_random_uuid(), 'Export cleanup', 'export-cleanup', 'Expires old export jobs and files.', '0 * * * *', 'ops', 'ENABLED', now() - interval '2 hours', 'SUCCEEDED', '${ADMIN_ID}', now(), now())
on conflict (slug) do update set name=excluded.name, status='ENABLED', last_run_at=excluded.last_run_at, last_status='SUCCEEDED', updated_at=now();
insert into notes (id, tenant_id, user_id, text, color, category, status, archived, "order", created_at, updated_at)
values
  ('${IDS.noteDemoFlow}', '${TENANT_ID}', '${ADMIN_ID}', 'Demo flow: dashboard → CRM → project → approvals → reporting.', 'yellow', 'Demo', 'ACTIVE', false, 1, now(), now()),
  ('${IDS.noteMention}', '${TENANT_ID}', '${ADMIN_ID}', 'Mention @Ava when showing collaborative comments.', 'blue', 'Demo', 'ACTIVE', false, 2, now(), now())
on conflict (id) do update set text=excluded.text, color=excluded.color, category=excluded.category, status=excluded.status, archived=false, "order"=excluded."order", updated_at=now();
insert into storage_buckets (id, name, slug, provider, region, is_public, status, object_count, total_bytes, created_by, created_at, updated_at)
values (gen_random_uuid(), 'Demo Documents', 'demo-documents', 'LOCAL', 'local', false, 'ACTIVE', 3, 245760, '${ADMIN_ID}', now(), now())
on conflict (slug) do update set name=excluded.name, object_count=excluded.object_count, total_bytes=excluded.total_bytes, status='ACTIVE', updated_at=now();
select 'ops demo rows ready' as seeded;
`,

  search: `
${common}
delete from saved_views
where tenant_id='${TENANT_ID}' and user_id='${ADMIN_ID}' and entity='leads' and name='Hot enterprise leads' and id <> '${IDS.savedViewLeads}';
insert into search_entity_types (id, tenant_id, key, label, sort_order, created_at)
values
  (gen_random_uuid(), '${TENANT_ID}', 'crm.lead', 'Leads', 1, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'project.project', 'Projects', 2, now()),
  (gen_random_uuid(), '${TENANT_ID}', 'task.item', 'Tasks', 3, now())
on conflict (tenant_id, key) do update set label=excluded.label, sort_order=excluded.sort_order;
insert into search_documents (id, tenant_id, entity_type, entity_id, title, subtitle, url, snippet, keywords, weight, updated_at, created_at)
values
  (gen_random_uuid(), '${TENANT_ID}', 'project.project', '${IDS.projectAtlas}', 'Atlas CRM Rollout', 'Nimbus Retail Group', '/projects/${IDS.projectAtlas}', 'Enterprise CRM rollout with pilot launch and governance.', array['atlas','nimbus','crm','project'], 90, now(), now()),
  (gen_random_uuid(), '${TENANT_ID}', 'crm.lead', '${IDS.leadOrbit}', 'Priya Raman', 'Orbit Health', '/leads/${IDS.leadOrbit}', 'Qualified healthcare lead with high demo fit.', array['orbit','healthcare','lead'], 75, now(), now()),
  (gen_random_uuid(), '${TENANT_ID}', 'task.item', '${IDS.taskKickoff}', 'Configure Nimbus sales pipeline', 'Atlas CRM Rollout', '/tasks/${IDS.taskKickoff}', 'Pilot sales pipeline configuration task.', array['task','pipeline','atlas'], 60, now(), now())
on conflict (tenant_id, entity_type, entity_id) do update set title=excluded.title, subtitle=excluded.subtitle, url=excluded.url, snippet=excluded.snippet, keywords=excluded.keywords, weight=excluded.weight, updated_at=now();
insert into favorites (id, tenant_id, user_id, entity_type, entity_id, label, href, created_at)
values (gen_random_uuid(), '${TENANT_ID}', '${ADMIN_ID}', 'project.project', '${IDS.projectAtlas}', 'Atlas CRM Rollout', '/projects/${IDS.projectAtlas}', now())
on conflict (tenant_id, user_id, entity_type, entity_id) do update set label=excluded.label, href=excluded.href;
insert into saved_views (id, tenant_id, user_id, entity, name, state, shared, is_default, created_by, created_at, updated_at)
values ('${IDS.savedViewLeads}', '${TENANT_ID}', '${ADMIN_ID}', 'leads', 'Hot enterprise leads', '{"filters":{"status":"QUALIFIED"},"sort":"-score"}'::jsonb, true, true, '${ADMIN_ID}', now(), now())
on conflict (id) do update set state=excluded.state, shared=true, is_default=true, updated_at=now();
select 'search demo rows ready' as seeded;
`,

  metadata: `
${common}
insert into entity_definitions (id, key, label, service, wired, description, sort_order, created_at, updated_at)
values
  (gen_random_uuid(), 'leads', 'Leads', 'crm-service', true, 'CRM lead custom fields for demo segmentation.', 1, now(), now()),
  (gen_random_uuid(), 'projects', 'Projects', 'project-service', true, 'Project delivery custom fields for demo governance.', 2, now(), now())
on conflict (key) do update set label=excluded.label, service=excluded.service, wired=true, description=excluded.description, updated_at=now();
insert into field_definitions (id, tenant_id, entity_key, key, label, help_text, type, required, default_value, validation, archived, "order", version, created_by, created_at, updated_at)
values
  ('${IDS.metadataLeadField}', '${TENANT_ID}', 'leads', 'cf_demo_fit', 'Demo Fit', 'How closely this prospect matches the demo story.', 'PICKLIST_SINGLE', false, '"medium"'::jsonb, null, false, 1, 1, '${ADMIN_ID}', now(), now()),
  ('${IDS.metadataProjectField}', '${TENANT_ID}', 'projects', 'cf_delivery_risk', 'Delivery Risk', 'Implementation risk summary used in the demo.', 'TEXT', false, '""'::jsonb, null, false, 1, 1, '${ADMIN_ID}', now(), now())
on conflict (tenant_id, entity_key, key) do update set label=excluded.label, help_text=excluded.help_text, type=excluded.type, archived=false, "order"=excluded."order", updated_at=now();
insert into picklists (id, field_definition_id, created_at, updated_at)
values ('${IDS.metadataLeadPicklist}', '${IDS.metadataLeadField}', now(), now())
on conflict (field_definition_id) do update set updated_at=now();
insert into picklist_values (id, picklist_id, value, label, "order", active, created_at, updated_at)
values
  (gen_random_uuid(), '${IDS.metadataLeadPicklist}', 'high', 'High', 1, true, now(), now()),
  (gen_random_uuid(), '${IDS.metadataLeadPicklist}', 'medium', 'Medium', 2, true, now(), now()),
  (gen_random_uuid(), '${IDS.metadataLeadPicklist}', 'low', 'Low', 3, true, now(), now())
on conflict (picklist_id, value) do update set label=excluded.label, "order"=excluded."order", active=true, updated_at=now();
insert into layouts (id, tenant_id, entity_key, sections, created_at, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', 'leads', '[{"id":"demo","title":"Demo Fields","fieldKeys":["cf_demo_fit"]}]'::jsonb, now(), now())
on conflict (tenant_id, entity_key) do update set sections=excluded.sections, updated_at=now();
select 'metadata demo rows ready' as seeded;
`,

  talentory: `
${common}
insert into skill_categories (id, tenant_id, name, sort_order, created_at)
values (gen_random_uuid(), '${TENANT_ID}', 'Delivery', 1, now()), (gen_random_uuid(), '${TENANT_ID}', 'CRM', 2, now())
on conflict (tenant_id, name) do update set sort_order=excluded.sort_order;
insert into job_roles (id, tenant_id, name, level, description, required_skills, sort_order, created_at)
values (gen_random_uuid(), '${TENANT_ID}', 'CRM Consultant', 'Senior', 'Leads discovery and implementation workstreams.', array['CRM Discovery','Data Migration','Stakeholder Management'], 1, now())
on conflict (tenant_id, name) do update set level=excluded.level, description=excluded.description, required_skills=excluded.required_skills;
insert into talent_skills (id, tenant_id, user_id, name, category, level, endorsements, verified, created_at, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', '${IDS.employeeNoah}', 'CRM Discovery', 'CRM', 4, 6, true, now(), now())
on conflict (user_id, name) do update set tenant_id=excluded.tenant_id, category=excluded.category, level=excluded.level, endorsements=excluded.endorsements, verified=true, updated_at=now();
select 'talentory demo rows ready' as seeded;
`,

  leave: `
${common}
delete from leave_requests
where tenant_id='${TENANT_ID}' and employee_id='${IDS.employeeMia}' and reason='Family travel' and id <> '${IDS.leaveRequestMia}';
insert into leave_types (id, tenant_id, name, code, description, is_paid, allow_half_day, requires_approval, color, created_at, updated_at)
values
  (gen_random_uuid(), '${TENANT_ID}', 'Annual Leave', 'AL', 'Paid annual leave', true, true, true, '#22c55e', now(), now()),
  (gen_random_uuid(), '${TENANT_ID}', 'Sick Leave', 'SL', 'Health and wellness leave', true, false, false, '#38bdf8', now(), now())
on conflict (tenant_id, code) do update set name=excluded.name, color=excluded.color, deleted_at=null, updated_at=now();
insert into leave_requests (id, tenant_id, employee_id, leave_type_id, start_date, end_date, days, half_day, reason, status, approver_id, created_at, updated_at)
select '${IDS.leaveRequestMia}', '${TENANT_ID}', '${IDS.employeeMia}', lt.id, current_date + interval '10 days', current_date + interval '12 days', 3, false, 'Family travel', 'PENDING', '${ADMIN_ID}', now(), now()
from leave_types lt where lt.tenant_id='${TENANT_ID}' and lt.code='AL'
on conflict (id) do update set start_date=excluded.start_date, end_date=excluded.end_date, status='PENDING', updated_at=now();
select 'leave demo rows ready' as seeded;
`,

  attendance: `
${common}
insert into shifts (id, tenant_id, name, start_time, end_time, working_days, is_default, is_active, created_at, updated_at)
select gen_random_uuid(), '${TENANT_ID}', 'General Shift', '09:00', '17:30', array[1,2,3,4,5], true, true, now(), now()
where not exists (select 1 from shifts where tenant_id='${TENANT_ID}' and name='General Shift');
insert into attendance_records (id, tenant_id, employee_id, date, check_in, check_out, status, work_minutes, notes, created_at, updated_at)
values (gen_random_uuid(), '${TENANT_ID}', '${IDS.employeeAva}', current_date, now() - interval '7 hours', now() - interval '30 minutes', 'PRESENT', 390, 'Demo attendance record', now(), now())
on conflict (tenant_id, employee_id, date) do update set check_in=excluded.check_in, check_out=excluded.check_out, status=excluded.status, work_minutes=excluded.work_minutes, updated_at=now();
select 'attendance demo rows ready' as seeded;
`,

  performance: `
${common}
delete from goals
where tenant_id='${TENANT_ID}' and employee_id='${IDS.employeeNoah}' and title='Launch Nimbus pilot pipeline' and id <> '${IDS.performanceGoalNoah}';
insert into review_cycles (id, tenant_id, name, start_date, end_date, self_due, manager_due, peer_due, is_active, created_at, updated_at)
select gen_random_uuid(), '${TENANT_ID}', 'H2 2026 Growth Review', current_date - interval '15 days', current_date + interval '45 days', current_date + interval '10 days', current_date + interval '20 days', current_date + interval '25 days', true, now(), now()
where not exists (select 1 from review_cycles where tenant_id='${TENANT_ID}' and name='H2 2026 Growth Review');
insert into goals (id, tenant_id, employee_id, title, description, status, due_date, progress, weight, skill_tag, created_at, updated_at)
values ('${IDS.performanceGoalNoah}', '${TENANT_ID}', '${IDS.employeeNoah}', 'Launch Nimbus pilot pipeline', 'Complete configuration and user enablement for pilot team.', 'ACTIVE', current_date + interval '30 days', 62, 40, 'CRM Discovery', now(), now())
on conflict (id) do update set status='ACTIVE', due_date=excluded.due_date, progress=excluded.progress, updated_at=now();
select 'performance demo rows ready' as seeded;
`,

  recruitment: `
${common}
insert into requisitions (id, tenant_id, title, department, location, headcount, status, priority, description, requirements, salary_min, salary_max, salary_currency, hiring_manager_id, approver_id, created_at, updated_at)
values ('${IDS.requisitionConsultant}', '${TENANT_ID}', 'Implementation Consultant', 'Delivery', 'Remote', 2, 'OPEN', 'HIGH', 'Customer implementation consultant for enterprise rollouts.', array['CRM','Discovery','SQL'], 110000, 140000, 'USD', '${IDS.employeeAva}', '${ADMIN_ID}', now(), now())
on conflict (id) do update set status='OPEN', priority='HIGH', updated_at=now();
update candidates
set requisition_id='${IDS.requisitionConsultant}', updated_at=now()
where tenant_id='${TENANT_ID}' and requisition_id in (select id from requisitions where tenant_id='${TENANT_ID}' and title='Implementation Consultant' and id <> '${IDS.requisitionConsultant}');
delete from candidates
where tenant_id='${TENANT_ID}' and email='jordan.lee@example.com' and id <> '${IDS.candidateJordan}';
delete from requisitions
where tenant_id='${TENANT_ID}' and title='Implementation Consultant' and id <> '${IDS.requisitionConsultant}';
insert into candidates (id, tenant_id, requisition_id, first_name, last_name, email, current_company, current_title, status, source, notes, created_at, updated_at)
values ('${IDS.candidateJordan}', '${TENANT_ID}', '${IDS.requisitionConsultant}', 'Jordan', 'Lee', 'jordan.lee@example.com', 'ScaleOps', 'Consultant', 'INTERVIEW', 'Referral', 'Strong demo candidate for recruitment workflow.', now(), now())
on conflict (id) do update set status='INTERVIEW', notes=excluded.notes, updated_at=now();
select 'recruitment demo rows ready' as seeded;
`,

  workplace: `
${common}
delete from expense_reports
where tenant_id='${TENANT_ID}' and employee_id='${IDS.employeeAva}' and title='Nimbus pilot travel' and id <> '${IDS.expenseNimbus}';
delete from announcements
where tenant_id='${TENANT_ID}' and title='Demo all-hands: Atlas pilot launch' and id <> '${IDS.announcementAtlas}';
insert into announcements (id, tenant_id, title, body, published_at, expires_at, author_id, audience, requires_ack, created_at, updated_at)
values ('${IDS.announcementAtlas}', '${TENANT_ID}', 'Demo all-hands: Atlas pilot launch', 'Join the all-hands to review CRM, PSA, HRMS, and workflow demo stories.', now() - interval '1 day', now() + interval '30 days', '${ADMIN_ID}', 'all', true, now(), now())
on conflict (id) do update set body=excluded.body, expires_at=excluded.expires_at, requires_ack=true, updated_at=now();
insert into workplace_policies (id, tenant_id, title, category, version, content, published_at, effective_at, requires_ack, author_id, created_at, updated_at)
select gen_random_uuid(), '${TENANT_ID}', 'Remote Work Policy', 'People', 202601, 'Demo policy for workplace acknowledgements.', now() - interval '10 days', now(), true, '${ADMIN_ID}', now(), now()
where not exists (select 1 from workplace_policies where tenant_id='${TENANT_ID}' and title='Remote Work Policy' and version=202601);
insert into assets (id, tenant_id, name, asset_tag, category, make, model, serial_number, purchase_date, purchase_cost_cents, currency, status, notes, created_at, updated_at)
select gen_random_uuid(), '${TENANT_ID}', 'Demo MacBook Pro', 'ASSET-DEMO-001', 'Laptop', 'Apple', 'MacBook Pro 14', 'DEMO-SN-001', current_date - interval '120 days', 249900, 'USD', 'ASSIGNED', 'Seeded demo asset', now(), now()
where not exists (select 1 from assets where tenant_id='${TENANT_ID}' and asset_tag='ASSET-DEMO-001');
insert into expense_reports (id, tenant_id, employee_id, title, status, currency, total_cents, approver_id, submitted_at, created_at, updated_at)
values ('${IDS.expenseNimbus}', '${TENANT_ID}', '${IDS.employeeAva}', 'Nimbus pilot travel', 'SUBMITTED', 'USD', 184500, '${ADMIN_ID}', now() - interval '2 days', now(), now())
on conflict (id) do update set status='SUBMITTED', total_cents=excluded.total_cents, updated_at=now();
select 'workplace demo rows ready' as seeded;
`,

  reporting: `
${common}
delete from dashboard_widgets
where "dashboardId"='${IDS.reportDashboard}' and title='Pipeline by Stage' and id <> '${IDS.dashboardWidgetPipeline}';
insert into dashboards (id, "tenantId", name, "ownerId", "roleSlug", "isDefault", "createdAt", "updatedAt")
values ('${IDS.reportDashboard}', '${TENANT_ID}', 'Executive Demo Dashboard', '${ADMIN_ID}', 'owner', true, now(), now())
on conflict (id) do update set name=excluded.name, "isDefault"=true, "updatedAt"=now();
insert into report_definitions (id, "tenantId", name, description, dataset, definition, visibility, "ownerId", "createdAt", "updatedAt")
values ('${IDS.reportPipeline}', '${TENANT_ID}', 'Pipeline by Stage', 'Demo report showing revenue by sales stage.', 'deals', '{"groupBy":"stage","measure":"valueCents"}'::jsonb, 'TENANT', '${ADMIN_ID}', now(), now())
on conflict (id) do update set name=excluded.name, definition=excluded.definition, "updatedAt"=now();
insert into dashboard_widgets (id, "dashboardId", type, title, "reportId", config, x, y, w, h, permission, "sortOrder")
values ('${IDS.dashboardWidgetPipeline}', '${IDS.reportDashboard}', 'BAR', 'Pipeline by Stage', '${IDS.reportPipeline}', '{"chart":"bar"}'::jsonb, 0, 0, 6, 4, 'reporting.dashboard.read', 1)
on conflict (id) do update set type='BAR', title=excluded.title, config=excluded.config, "sortOrder"=excluded."sortOrder";
insert into rm_deals (id, "tenantId", "entityId", version, name, account, "ownerName", stage, status, "valueCents", currency, "sourceCreatedAt", "ingestedAt")
values ('${IDS.reportDealReadModel}', '${TENANT_ID}', '${IDS.dealNimbus}', 1, 'Nimbus Enterprise Renewal', 'Nimbus Retail Group', 'Noah Chen', 'proposal', 'OPEN', 42000000, 'USD', now() - interval '30 days', now())
on conflict ("tenantId", "entityId") do update set name=excluded.name, account=excluded.account, stage=excluded.stage, status=excluded.status, "valueCents"=excluded."valueCents", "ingestedAt"=now();
select 'reporting demo rows ready' as seeded;
`,

  releases: `
${common}
insert into releases (id, version, name, status, channel, notes, is_current, released_at, created_by, created_at, updated_at)
values ('${IDS.releaseDemo}', '2026.7-demo', 'AKechi CRM Demo Release', 'RELEASED', 'STABLE', 'Showcase release with seeded CRM, PSA, HRMS, workflow, and reporting data.', true, now() - interval '1 day', '${ADMIN_ID}', now(), now())
on conflict (version) do update set name=excluded.name, status='RELEASED', channel='STABLE', notes=excluded.notes, is_current=true, released_at=excluded.released_at, deleted_at=null, updated_at=now();
insert into release_items (id, release_id, type, title, description, area, sort_order, created_at)
values ('${IDS.releaseFeature}', '${IDS.releaseDemo}', 'FEATURE', 'Demo workspace data pack', 'Adds a guided data set across CRM, PSA, HRMS, workflow, reporting, and admin surfaces.', 'platform', 1, now())
on conflict (id) do update set title=excluded.title, description=excluded.description, area=excluded.area;
insert into deployments (id, release_id, version, environment, status, notes, started_at, finished_at, deployed_by, created_at)
values ('${IDS.deploymentProd}', '${IDS.releaseDemo}', '2026.7-demo', 'PRODUCTION', 'SUCCEEDED', 'Demo release deployed to local showcase stack.', now() - interval '2 hours', now() - interval '90 minutes', '${ADMIN_ID}', now())
on conflict (id) do update set status='SUCCEEDED', notes=excluded.notes, finished_at=excluded.finished_at;
select 'releases demo rows ready' as seeded;
`,

  workflow: `
${common}
insert into workflow_definitions (id, "tenantId", key, name, description, "entityType", "triggerType", "triggerEvent", "isSystem", "isActive", "createdBy", "createdAt", "updatedAt")
values ('${IDS.workflowDefinition}', '${TENANT_ID}', 'demo.project-approval', 'Demo Project Approval', 'Approval flow for project requests in the demo tenant.', 'project.request', 'MANUAL', null, true, true, '${ADMIN_ID}', now(), now())
on conflict ("tenantId", key) do update set name=excluded.name, "isActive"=true, "updatedAt"=now();
insert into workflow_versions (id, "definitionId", version, status, steps, conditions, "createdBy", "createdAt")
select '${IDS.workflowVersion}', wd.id, 1, 'PUBLISHED', '[{"id":"approval","type":"approval","name":"Owner approval"}]'::jsonb, '{}'::jsonb, '${ADMIN_ID}', now()
from workflow_definitions wd where wd."tenantId"='${TENANT_ID}' and wd.key='demo.project-approval'
on conflict ("definitionId", version) do update set status='PUBLISHED', steps=excluded.steps, conditions=excluded.conditions;
insert into workflow_instances (id, "tenantId", "definitionId", "versionId", "entityType", "entityId", status, "currentStepId", context, "hopCount", "triggeredBy", "startedAt")
select '${IDS.workflowInstance}', '${TENANT_ID}', wd.id, wv.id, 'project.request', '${IDS.projectRequest}', 'WAITING', 'approval', '{"demo":true}'::jsonb, 0, '${ADMIN_ID}', now() - interval '1 day'
from workflow_definitions wd
join workflow_versions wv on wv."definitionId"=wd.id and wv.version=1
where wd."tenantId"='${TENANT_ID}' and wd.key='demo.project-approval'
on conflict (id) do update set "definitionId"=excluded."definitionId", "versionId"=excluded."versionId", status='WAITING', "currentStepId"='approval', context=excluded.context;
insert into workflow_step_runs (id, "instanceId", "stepId", "stepType", status, "idempotencyKey", input, output, "startedAt")
values ('${IDS.workflowStepRun}', '${IDS.workflowInstance}', 'approval', 'approval', 'WAITING', '${IDS.workflowInstance}:approval', '{"demo":true}'::jsonb, '{}'::jsonb, now() - interval '1 day')
on conflict ("idempotencyKey") do update set status='WAITING', input=excluded.input, output=excluded.output;
insert into approval_requests (id, "tenantId", "instanceId", "stepRunId", "entityType", "entityId", title, subtitle, mode, status, approvers, "requestedBy", "requestedAt", "dueAt", escalated)
values ('${IDS.workflowApproval}', '${TENANT_ID}', '${IDS.workflowInstance}', '${IDS.workflowStepRun}', 'project.request', '${IDS.projectRequest}', 'Approve Customer Success Playbook', 'Project request from Demo Admin', 'ANY', 'PENDING', array['${ADMIN_ID}'::uuid], '${ADMIN_ID}', now() - interval '1 day', now() + interval '2 days', false)
on conflict (id) do update set status='PENDING', approvers=excluded.approvers, "dueAt"=excluded."dueAt", escalated=false, "decidedAt"=null;
select 'workflow demo rows ready' as seeded;
`,

  apimgmt: `
${common}
insert into api_clients (id, name, description, owner_email, website, customer_tenant_id, customer_name, status, created_by, created_at, updated_at)
select gen_random_uuid(), 'Demo Integration App', 'Showcase API client for developer platform demos.', 'admin@rocketcrm.local', 'https://demo.rocketcrm.local', '${TENANT_ID}', 'AKechi CRM Demo', 'ACTIVE', '${ADMIN_ID}', now(), now()
where not exists (select 1 from api_clients where customer_tenant_id='${TENANT_ID}' and name='Demo Integration App');
insert into webhook_endpoints (id, tenant_id, name, url, secret_hash, active, failure_count, created_by, created_at, updated_at)
select gen_random_uuid(), '${TENANT_ID}', 'Demo Webhook Receiver', 'https://webhook.site/rocketcrm-demo', 'demo-secret-hash', true, 0, '${ADMIN_ID}', now(), now()
where not exists (select 1 from webhook_endpoints where tenant_id='${TENANT_ID}' and name='Demo Webhook Receiver');
insert into webhook_subscriptions (id, endpoint_id, event_name, created_at)
select gen_random_uuid(), id, 'crm.lead.created', now() from webhook_endpoints where tenant_id='${TENANT_ID}' and name='Demo Webhook Receiver'
on conflict (endpoint_id, event_name) do nothing;
select 'api management demo rows ready' as seeded;
`,

  knowledgebase: `
${common}
insert into kb_categories (id, name, slug, description, icon, sort_order, created_by, created_at, updated_at)
values ('${IDS.kbCategory}', 'Demo Guides', 'demo-guides', 'Knowledge base content for demos.', 'BookOpen', 1, '${ADMIN_ID}', now(), now())
on conflict (slug) do update set name=excluded.name, description=excluded.description, updated_at=now();
insert into kb_articles (id, title, slug, summary, body, status, category_id, tags, author_name, is_featured, views, helpful_count, published_at, created_by, created_at, updated_at)
values (gen_random_uuid(), 'Running the AKechi CRM demo', 'running-rocketcrm-demo', 'A guided path through every major AKechi CRM module.', '<p>Start at Dashboard, then CRM, Projects, Actions, HRMS, Reporting, and Admin.</p>', 'PUBLISHED', '${IDS.kbCategory}', array['demo','showcase'], 'Demo Admin', true, 128, 17, now(), '${ADMIN_ID}', now(), now())
on conflict (slug) do update set title=excluded.title, body=excluded.body, status='PUBLISHED', is_featured=true, updated_at=now();
select 'knowledge base demo rows ready' as seeded;
`,

  assistant: `
${common}
delete from assistant_suggestions
where tenant_id='${TENANT_ID}' and tool='demo-playbook'
  and text in ('Summarize the Atlas CRM rollout risks', 'Draft a follow-up email for Nimbus Retail Group')
  and id not in ('${IDS.assistantSuggestionRisk}', '${IDS.assistantSuggestionEmail}');
delete from assistant_conversations
where tenant_id='${TENANT_ID}' and user_id='${ADMIN_ID}' and title='Demo preparation' and id <> '${IDS.assistantConversationDemo}';
insert into assistant_tools (id, tenant_id, key, name, description, enabled, sort_order, created_at)
values (gen_random_uuid(), '${TENANT_ID}', 'demo-playbook', 'Demo Playbook', 'Suggests demo talk tracks and next best actions.', true, 1, now())
on conflict (tenant_id, key) do update set name=excluded.name, description=excluded.description, enabled=true;
insert into assistant_suggestions (id, tenant_id, text, tool, sort_order, created_at)
values
  ('${IDS.assistantSuggestionRisk}', '${TENANT_ID}', 'Summarize the Atlas CRM rollout risks', 'demo-playbook', 1, now()),
  ('${IDS.assistantSuggestionEmail}', '${TENANT_ID}', 'Draft a follow-up email for Nimbus Retail Group', 'demo-playbook', 2, now())
on conflict (id) do update set text=excluded.text, tool=excluded.tool, sort_order=excluded.sort_order;
insert into assistant_conversations (id, tenant_id, user_id, title, tool, created_at, updated_at)
values ('${IDS.assistantConversationDemo}', '${TENANT_ID}', '${ADMIN_ID}', 'Demo preparation', 'demo-playbook', now(), now())
on conflict (id) do update set title=excluded.title, tool=excluded.tool, updated_at=now();
select 'assistant demo rows ready' as seeded;
`,
};

const order = [
  'tenant', 'identity', 'authorization', 'employee', 'audit', 'crm', 'project', 'sales', 'timesheet', 'task', 'wbs', 'help',
  'billing', 'featureflags', 'notification', 'ops', 'search', 'metadata', 'talentory', 'leave', 'attendance', 'performance',
  'recruitment', 'workplace', 'reporting', 'releases', 'workflow', 'apimgmt', 'knowledgebase', 'assistant',
];

for (const db of order) {
  if (!seeds[db]) continue;
  console.log(`\n=== Seeding ${db} ===`);
  runSql(db, seeds[db]);
}

console.log('\nDemo showcase seed complete.');
console.log(`Login: workspace demo / ${ADMIN_EMAIL} / Admin!Passw0rd123`);
