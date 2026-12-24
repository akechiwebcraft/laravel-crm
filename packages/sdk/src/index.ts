/**
 * @rocketcrm/sdk — the single HTTP client for talking to the AKechi CRM API
 * gateway. Nothing in a consuming app should call fetch/axios directly; build a
 * client with {@link createSdk} and use its typed service clients.
 *
 *   const sdk = createSdk({ baseURL: 'http://localhost:8080', tokenStore });
 *   const me  = await sdk.identity.me();
 *   const ts  = await sdk.tenant.list();
 *
 * Cross-cutting concerns (Axios client, Error Handler, Refresh Token Handler,
 * Retry, Interceptor, Tenant Header, Correlation ID, Logger) are all wired by
 * the factory from the {@link SdkConfig} hooks.
 */
import { ApiClient } from './core/api-client';
import type { SdkConfig } from './core/types';
import { IdentityService } from './services/identity';
import { TenantService } from './services/tenant';
import { RbacService } from './services/rbac';
import { NotificationService } from './services/notification';
import { AuditService } from './services/audit';
import { ProjectService } from './services/project';
import { ProjectRequestService } from './services/project-request';
import { EngagementService } from './services/engagement';
import { TimesheetService } from './services/timesheet';
import { TaskService } from './services/task';
import { EmployeeService } from './services/employee';
import { CapacityService } from './services/capacity';
import { SalesService } from './services/sales';
import { CrmService } from './services/crm';
import { BillingService } from './services/billing';
import { PlatformService } from './services/platform';
import { ApiManagementService } from './services/api-management';
import { ReleasesService } from './services/releases';
import { KnowledgeBaseService } from './services/knowledge-base';
import { OpsService } from './services/ops';
import { WbsService } from './services/wbs';
import { HelpService } from './services/help';
import { TalentoryService } from './services/talentory';
import { SearchService } from './services/search';
import { AssistantService } from './services/assistant';
import { HealthService } from './services/health';
import { MetadataService } from './services/metadata';
import { WorkflowService } from './services/workflow';
import { ReportingService } from './services/reporting';
import { LeaveService } from './services/leave';
import { AttendanceService } from './services/attendance';
import { PerformanceService } from './services/performance';
import { RecruitmentService } from './services/recruitment';
import { WorkplaceService } from './services/workplace';
import { PayrollService } from './services/payroll';

export interface RocketCrmSdk {
  /** The low-level client (typed verbs + transparent `proxy()`). */
  client: ApiClient;
  identity: IdentityService;
  tenant: TenantService;
  rbac: RbacService;
  notification: NotificationService;
  audit: AuditService;
  project: ProjectService;
  projectRequest: ProjectRequestService;
  engagement: EngagementService;
  timesheet: TimesheetService;
  task: TaskService;
  employee: EmployeeService;
  capacity: CapacityService;
  sales: SalesService;
  crm: CrmService;
  billing: BillingService;
  platform: PlatformService;
  apiManagement: ApiManagementService;
  releases: ReleasesService;
  knowledgeBase: KnowledgeBaseService;
  ops: OpsService;
  wbs: WbsService;
  help: HelpService;
  talentory: TalentoryService;
  search: SearchService;
  assistant: AssistantService;
  health: HealthService;
  metadata: MetadataService;
  workflow: WorkflowService;
  reporting: ReportingService;
  // Doc 29 — HRMS track
  leave: LeaveService;
  attendance: AttendanceService;
  performance: PerformanceService;
  recruitment: RecruitmentService;
  workplace: WorkplaceService;
  payroll: PayrollService;
}

/** Build a fully-wired SDK instance from config. */
export function createSdk(config: SdkConfig): RocketCrmSdk {
  const client = new ApiClient(config);
  return {
    client,
    identity: new IdentityService(client),
    tenant: new TenantService(client),
    rbac: new RbacService(client),
    notification: new NotificationService(client),
    audit: new AuditService(client),
    project: new ProjectService(client),
    projectRequest: new ProjectRequestService(client),
    engagement: new EngagementService(client),
    timesheet: new TimesheetService(client),
    task: new TaskService(client),
    employee: new EmployeeService(client),
    capacity: new CapacityService(client),
    sales: new SalesService(client),
    crm: new CrmService(client),
    billing: new BillingService(client),
    platform: new PlatformService(client),
    apiManagement: new ApiManagementService(client),
    releases: new ReleasesService(client),
    knowledgeBase: new KnowledgeBaseService(client),
    ops: new OpsService(client),
    wbs: new WbsService(client),
    help: new HelpService(client),
    talentory: new TalentoryService(client),
    search: new SearchService(client),
    assistant: new AssistantService(client),
    health: new HealthService(client),
    metadata: new MetadataService(client),
    workflow: new WorkflowService(client),
    reporting: new ReportingService(client),
    // Doc 29 — HRMS track
    leave: new LeaveService(client),
    attendance: new AttendanceService(client),
    performance: new PerformanceService(client),
    recruitment: new RecruitmentService(client),
    workplace: new WorkplaceService(client),
    payroll: new PayrollService(client),
  };
}

// ── Public surface ────────────────────────────────────────────────────────────
export { ApiClient } from './core/api-client';
export type { ProxyRequest } from './core/api-client';
export { createAxiosClient } from './core/axios-client';
export type { AxiosClient } from './core/axios-client';
export { SdkError } from './core/errors';
export type { RawResponse } from './core/errors';
export { normalizeError } from './core/errors';
export { RefreshTokenHandler } from './core/refresh';
export { createConsoleLogger, noopLogger } from './core/logger';
export {
  generateCorrelationId,
  DEFAULT_CORRELATION_HEADER,
  DEFAULT_TENANT_HEADER,
} from './core/headers';
export { DEFAULT_RETRY } from './core/retry';

export { IdentityService } from './services/identity';
export { TenantService } from './services/tenant';
export { RbacService } from './services/rbac';
export { NotificationService } from './services/notification';
export { AuditService } from './services/audit';
export { ProjectService } from './services/project';
export { ProjectRequestService } from './services/project-request';
export { EngagementService } from './services/engagement';
export { TimesheetService } from './services/timesheet';
export { TaskService } from './services/task';
export { EmployeeService } from './services/employee';
export { CapacityService } from './services/capacity';
export { SalesService } from './services/sales';
export { CrmService } from './services/crm';
export { BillingService } from './services/billing';
export { PlatformService } from './services/platform';
export { ApiManagementService } from './services/api-management';
export { ReleasesService } from './services/releases';
export { KnowledgeBaseService } from './services/knowledge-base';
export { OpsService } from './services/ops';
export { WbsService } from './services/wbs';
export { HelpService } from './services/help';
export { TalentoryService } from './services/talentory';
export { SearchService } from './services/search';
export type { SearchSynonym, SearchEntityTypeConfig, SearchIndexStatusRow } from './services/search';
export { AssistantService } from './services/assistant';
export type {
  ResolvedAssistantSettings,
  AssistantSettingsResponse,
  AssistantPromptTemplate,
} from './services/assistant';
export { HealthService } from './services/health';
export { MetadataService } from './services/metadata';
export { WorkflowService } from './services/workflow';
export { ReportingService } from './services/reporting';

export type * from './core/types';
export type * from './services/models';
export type {
  WorkflowDefinitionModel,
  WorkflowVersionModel,
  WorkflowStepModel,
  WorkflowInstanceModel,
  WorkflowTestRunResult,
  WorkflowTraceEntry,
  CreateWorkflowInput,
  PendingApprovalItem,
  WorkflowTriggerType,
  WorkflowVersionStatus,
  WorkflowInstanceStatus,
} from './services/workflow';
export type {
  DatasetModel,
  DatasetColumn,
  ReportModel,
  ReportRunModel,
  ReportDefinition,
  ReportFilter,
  ReportAggregate,
  RunResult,
  ScheduleModel,
  DashboardModel,
  DashboardWidgetModel,
  CreateReportInput,
  UpdateReportInput,
  AdhocRunInput,
  CreateScheduleInput,
  UpdateScheduleInput,
  CreateDashboardInput,
  UpdateDashboardInput,
  WidgetInput,
  ReportVisibility,
  ScheduleCadence,
  RunStatus,
  WidgetType,
} from './services/reporting';
export type {
  RetentionPolicy,
  UpsertRetentionPolicyInput,
  RetentionDryRunResult,
  LegalHold,
  CreateLegalHoldInput,
  DsrStep,
  DsrRequest,
  CreateDsrInput,
  AccessReview,
  AttestInput,
  Attestation,
  HashChainVerifyResult,
  AuditCheckpoint,
  AnalyticsWindow,
  AnalyticsWindowResult,
  AnalyticsSummary,
  AnalyticsActivity,
  ModuleUsage,
  TenantUsage,
} from './services/audit';
// Doc 29 — HRMS track service type exports
export { LeaveService } from './services/leave';
export type { LeaveType, LeaveBalance, LeaveRequest, HolidayCalendar } from './services/leave';
export { AttendanceService } from './services/attendance';
export type { AttendanceRecord, Shift } from './services/attendance';
export { PerformanceService } from './services/performance';
export type { Goal, ReviewCycle, Review } from './services/performance';
export { RecruitmentService } from './services/recruitment';
export type { Requisition, Candidate, Interview } from './services/recruitment';
export { WorkplaceService } from './services/workplace';
export type { Asset, Announcement } from './services/workplace';
export { PayrollService } from './services/payroll';
export type {
  PayComponent,
  EmployeeCompensation,
  PayrollRun,
  PayrollRunDetail,
  CalculatedRun,
  Payslip,
  PayslipLine,
  SkippedEmployee,
  PayFrequency,
  PayComponentType,
  CalculationMethod,
  PayrollRunStatus,
  PayslipStatus,
} from './services/payroll';
