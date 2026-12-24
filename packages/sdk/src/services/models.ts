/**
 * Lightweight read models for the service clients — a curated subset of the
 * backend DTOs the SDK surfaces. Kept independent of the NestJS service
 * packages (which are CommonJS/Node-targeted) so the SDK stays portable.
 */
import type { CursorMeta, TokenPair } from '../core/types';

// ── History/restore (doc 20 FR5) ────────────────────────────────────────────
/**
 * Optional restore-flow parameters accepted by `updateProject`/`updateTask`/
 * `updateLead`/`updateTicket`. `expectedUpdatedAt` (ISO string, from the row
 * the History tab read) becomes an optimistic-lock precondition — the server
 * 409s if the row changed since. `restoreOf` (an audit-log-entry id) is sent
 * as the `x-restore-of` header, threaded server-side into that mutation's own
 * audit-facing event for provenance — never a raw DB write.
 */
export interface RestoreOptions {
  expectedUpdatedAt?: string;
  restoreOf?: string;
}

// ── Bulk actions & CSV export (doc 17) ───────────────────────────────────────
export interface BulkActionRequest {
  /** Module-specific action key, e.g. `assign-owner` | `change-status` | `delete`. */
  action: string;
  /** Explicit ids (page selection). */
  ids?: string[];
  /** Filter for select-all-matching (server re-resolves, capped 10k). */
  filter?: Record<string, unknown>;
  /** Action parameters, e.g. `{ ownerName }` or `{ status }`. */
  params?: Record<string, unknown>;
}

export interface BulkItemFailure {
  id: string;
  code: string;
  message: string;
}

export interface BulkResult {
  total: number;
  succeeded: number;
  failed: number;
  failures: BulkItemFailure[];
  capped: boolean;
}

export interface BulkDryRun {
  dryRun: true;
  matched: number;
  capped: boolean;
}

export type BulkOutcome = BulkResult | BulkDryRun;

/** Returned by an export endpoint when the set exceeds the sync threshold. */
export interface ExportJobRef {
  jobId: string;
  status: string;
}

export interface ExportJob {
  id: string;
  tenantId: string;
  requestedBy: string;
  entity: string;
  filter?: Record<string, unknown> | null;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  rowCount?: number | null;
  objectRef?: string | null;
  filename?: string | null;
  error?: string | null;
  expiresAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
}

// ── Identity ────────────────────────────────────────────────────────────────
export interface LoginRequest {
  tenantId: string;
  email: string;
  password: string;
  mfaCode?: string;
}

export interface AuthenticatedUser {
  userId: string;
  tenantId: string;
  sessionId: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  roles?: string[];
  permissions?: string[];
}

export interface UserProfile {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  status: string;
  mfaEnabled?: boolean;
  lastLoginAt?: string | null;
  createdAt?: string;
  /** BCP-47(-ish) UI locale preference, e.g. "en", "es". Doc 21. */
  locale?: string;
  /** IANA timezone, e.g. "Europe/London". */
  timezone?: string;
}

export interface Session {
  id: string;
  userId: string;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string;
  lastSeenAt?: string;
  expiresAt?: string;
  current?: boolean;
}

export interface PasswordPolicy {
  minLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireNumber: boolean;
  requireSymbol: boolean;
  reuseHistoryCount: number;
  isDefault: boolean;
}

export interface SessionPolicy {
  idleTimeoutSeconds: number;
  warningSeconds: number;
  absoluteSessionSeconds: number;
  isDefault: boolean;
}

export interface ApiToken {
  id: string;
  name: string;
  lastUsedAt?: string | null;
  createdAt: string;
  /** Only returned once, on creation. */
  token?: string;
}

export interface LoginResult extends TokenPair {
  /** Some deployments inline the principal on login. */
  user?: AuthenticatedUser;
}

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';

export interface Invitation {
  id: string;
  tenantId: string;
  email: string;
  roleIds: string[];
  status: InvitationStatus;
  invitedBy?: string | null;
  expiresAt: string;
  acceptedAt?: string | null;
  createdAt: string;
}

// ── Tenant ──────────────────────────────────────────────────────────────────
export interface Tenant {
  id: string;
  name: string;
  slug: string;
  status: string;
  plan?: string;
  organizationId?: string;
  suspendedAt?: string | null;
  suspendReason?: string | null;
  archivedAt?: string | null;
  createdAt?: string;
}

export interface TenantDomain {
  id: string;
  tenantId: string;
  domain: string;
  isPrimary: boolean;
  verifiedAt?: string | null;
  verificationToken?: string | null;
  verificationExpiresAt?: string | null;
  createdAt: string;
}

export interface TenantBranding {
  tenantId: string;
  logoUrl?: string | null;
  primaryColor?: string | null;
}

/** Doc 21 — tenant-wide regional defaults (also the tenant-default UI locale). */
export interface TenantSettings {
  tenantId: string;
  locale: string;
  timezone: string;
  dateFormat: string;
  currency: string;
  custom?: Record<string, unknown>;
}

/** Doc 21 — a tenant's translation overrides for one locale, key -> value. */
export interface TenantTranslations {
  locale: string;
  translations: Record<string, string>;
}

export interface TenantTranslationLocaleSummary {
  locale: string;
  count: number;
}

// ── Authorization (RBAC) ──────────────────────────────────────────────────────
export interface Role {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  description?: string | null;
  isSystem: boolean;
  /** Granted permission keys — the field the API actually returns. */
  permissionKeys: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface RoleAssignment {
  assignmentId: string;
  roleId: string;
  scopeType: 'GLOBAL' | 'BRANCH' | 'DEPARTMENT' | 'RECORD' | 'FIELD';
  scopeId?: string | null;
  assignedAt: string;
  role: { id: string; name: string; slug: string; permissionKeys: string[] };
}

export interface RoleDiff {
  added: string[];
  removed: string[];
  common: string[];
}

export interface Permission {
  id: string;
  key: string;
  module?: string;
  resource?: string;
  action?: string;
  description?: string;
  group?: string;
}

export interface PermissionGroup {
  id: string;
  name: string;
  permissions: Permission[];
}

export interface PermissionCheckRequest {
  userId: string;
  permissions: string[];
}

export interface PermissionCheckResult {
  allowed: boolean;
  results: Record<string, boolean>;
}

export type OverrideEffect = 'ALLOW' | 'DENY';

export interface PermissionOverride {
  id: string;
  tenantId: string;
  userId: string;
  permissionKey: string;
  effect: OverrideEffect;
  expiresAt?: string | null;
  grantedBy?: string | null;
  reason?: string | null;
  createdAt: string;
}

export interface PermissionDelegation {
  id: string;
  tenantId: string;
  fromUserId: string;
  toUserId: string;
  permissionKey?: string | null;
  startsAt: string;
  endsAt: string;
  approvedBy?: string | null;
  createdAt: string;
}

export type AccessRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AccessRequest {
  id: string;
  tenantId: string;
  userId: string;
  permissionKey: string;
  status: AccessRequestStatus;
  reason?: string | null;
  approverId?: string | null;
  expiresAt?: string | null;
  decidedAt?: string | null;
  createdAt: string;
}

export interface EffectiveGrant {
  key: string;
  source: 'role' | 'override' | 'delegation';
  roleId?: string;
  overrideId?: string;
  delegationId?: string;
}

export type OrgUnitType =
  | 'COMPANY'
  | 'BUSINESS_UNIT'
  | 'DEPARTMENT'
  | 'TEAM'
  | 'LOCATION'
  | 'BRANCH'
  | 'DIVISION'
  | 'PROJECT';

export interface OrgUnit {
  id: string;
  tenantId: string;
  parentId?: string | null;
  type: OrgUnitType;
  name: string;
}

// ── Notification ──────────────────────────────────────────────────────────────
export interface Notification {
  id: string;
  channel: string;
  type?: string;
  subject?: string;
  body?: string;
  status: string;
  readAt?: string | null;
  createdAt: string;
}

// (doc 20) — the caller's own @mention inbox (centralized in notification-service).
export interface Mention {
  id: string;
  mentionedUserId: string;
  actorId?: string;
  actorName?: string;
  sourceType: string;
  sourceId: string;
  commentId?: string;
  deepLink: string;
  permissionKey?: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationTemplate {
  id: string;
  key: string;
  channel: string;
  subject?: string;
  body?: string;
}

export interface SendNotificationRequest {
  userId: string;
  channel: string;
  type?: string;
  subject?: string;
  body?: string;
  data?: Record<string, unknown>;
}

// ── Audit ─────────────────────────────────────────────────────────────────────
export interface AuditLog {
  id: string;
  action: string;
  resourceType?: string;
  resourceId?: string;
  actorId?: string | null;
  outcome?: string;
  ip?: string | null;
  createdAt: string;
}

// (doc 20) — a record's audited change history, feeding the History tab +
// DiffViewer. Deliberately a separate shape from the (pre-existing, already
// stale relative to the real backend fields) `AuditLog` type above — this one
// matches `services/audit-service`'s actual `AuditLog`/`AuditChange` models.
export interface AuditChangeEntry {
  field: string;
  before: unknown;
  after: unknown;
}

export interface AuditHistoryEntry {
  id: string;
  module: string;
  entity: string;
  entityId?: string;
  action: string;
  userId?: string;
  beforeValue?: unknown;
  afterValue?: unknown;
  metadata?: unknown;
  createdAt: string;
  changes: AuditChangeEntry[];
}

export interface LoginLog {
  id: string;
  userId?: string | null;
  email?: string;
  outcome: string;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string;
}

// ── Projects ──────────────────────────────────────────────────────────────────
/**
 * Doc 30 — one row per CRM company that has at least one linked project.
 * `clientName` is project-service's snapshot; resolve the live name from
 * crm-service when it matters.
 */
export interface ClientSummary {
  clientId: string;
  clientName: string | null;
  projectCount: number;
  activeCount: number;
  completedCount: number;
}

export interface Project {
  id: string;
  name: string;
  code?: string;
  /** Legacy free-text client name; prefer clientId/clientName (doc 30). */
  client?: string;
  /** Doc 30 — the client as a CRM Company id. */
  clientId?: string | null;
  /** Doc 30 — snapshot of the linked company's name. */
  clientName?: string | null;
  description?: string;
  status: string;
  priority?: string;
  /** 0–100. */
  progress?: number;
  budget?: number;
  currency?: string;
  startDate?: string | null;
  dueDate?: string | null;
  memberCount?: number;
  isInternal?: boolean;
  updatedAt?: string;
  createdAt?: string;
}

export interface ProjectMember {
  id: string;
  userId: string;
  name?: string;
  email?: string;
  role?: string;
  avatarUrl?: string | null;
}

export interface ProjectComment {
  id: string;
  authorId?: string;
  authorName?: string;
  /** Sanitized rendered HTML (server-derived from bodyJson). */
  body: string;
  /** Doc 20: sanitized TipTap JSON — feed to RichTextRenderer. */
  bodyJson?: TipTapDoc;
  /** Doc 20: emoji -> userId[]. */
  reactions?: Record<string, string[]>;
  createdAt: string;
}

export interface ProjectAttachment {
  id: string;
  name: string;
  size?: number;
  contentType?: string;
  url?: string;
  uploadedBy?: string;
  createdAt: string;
}

export interface ProjectTimelineEvent {
  id: string;
  title: string;
  description?: string;
  /** e.g. milestone | phase | release. */
  type?: string;
  date: string;
  status?: string;
}

export interface ProjectActivity {
  id: string;
  action: string;
  actorName?: string;
  detail?: string;
  createdAt: string;
}

export interface ProjectListQuery extends ListQuery {
  search?: string;
  status?: string;
  /** Sort key, prefix with `-` for descending (e.g. `-updatedAt`). */
  sort?: string;
  internal?: boolean;
}

// ── Internal project requests (approval flow) ───────────────────────────────────
export type ProjectRequestStatus =
  | 'draft'
  | 'submitted'
  | 'in_review'
  | 'approved'
  | 'rejected'
  | 'cancelled';

export interface ProjectRequest {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority?: string;
  department?: string;
  requestedById?: string;
  requestedBy?: string;
  budget?: number;
  currency?: string;
  /** Set once a decision is made. */
  decidedBy?: string;
  decidedAt?: string | null;
  decisionNote?: string;
  /** Populated after approval — the project this request became. */
  projectId?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ProjectRequestEvent {
  id: string;
  /** submitted | approved | rejected | commented | updated | … */
  action: string;
  actorName?: string;
  note?: string;
  fromStatus?: string;
  toStatus?: string;
  createdAt: string;
}

export interface ProjectRequestListQuery extends ListQuery {
  search?: string;
  status?: string;
  sort?: string;
}

export interface ApprovalDecision {
  note?: string;
}

// ── Engagement (project staffing / allocation) ──────────────────────────────────
export interface Engagement {
  id: string;
  projectId: string;
  userId: string;
  name?: string;
  email?: string;
  role?: string;
  /** 0–100 — share of the person's capacity on this project. */
  allocationPct?: number;
  /** 0–100 — the person's free capacity right now. */
  availabilityPct?: number;
  billable?: boolean;
  billRate?: number;
  currency?: string;
  skills?: string[];
  startDate?: string | null;
  endDate?: string | null;
  status?: string;
}

export interface EngagementHistoryEvent {
  id: string;
  action: string;
  actorName?: string;
  note?: string;
  fromValue?: string;
  toValue?: string;
  createdAt: string;
}

export interface EngagementInput {
  userId: string;
  role?: string;
  allocationPct?: number;
  billable?: boolean;
  startDate?: string;
  endDate?: string;
}

// ── Timesheets ──────────────────────────────────────────────────────────────────
export interface TimesheetEntry {
  id: string;
  date: string;
  projectId?: string;
  projectName?: string;
  taskId?: string;
  taskName?: string;
  /** Doc 30 — server-derived task key snapshot (e.g. "ROC-128"). */
  taskKey?: string;
  hours: number;
  billable?: boolean;
  note?: string;
}

/** Doc 30 — the "Log time" convenience path (POST /timesheets/entries/from-task). */
export interface LogTimeFromTaskInput {
  taskId: string;
  date: string;
  hours: number;
  billable?: boolean;
  note?: string;
}

export interface TimesheetComment {
  id: string;
  authorName?: string;
  body: string;
  createdAt: string;
}

export interface Timesheet {
  id: string;
  userId?: string;
  ownerName?: string;
  periodStart: string;
  periodEnd: string;
  /** draft | submitted | approved | rejected. */
  status: string;
  totalHours: number;
  billableHours?: number;
  submittedAt?: string | null;
  decidedAt?: string | null;
  decidedBy?: string;
  entries?: TimesheetEntry[];
  comments?: TimesheetComment[];
}

export interface TimesheetSummary {
  weekHours: number;
  targetHours: number;
  billableHours?: number;
  submitted?: boolean;
}

export interface TimesheetQuery extends ListQuery {
  /** Inclusive ISO date range. */
  from?: string;
  to?: string;
  userId?: string;
  status?: string;
}

export interface BackdatedRequestInput {
  date: string;
  hours: number;
  projectId?: string;
  reason: string;
}

// ── Tasks (Kanban / Agile) ────────────────────────────────────────────────────────
export type TaskType = 'epic' | 'story' | 'task' | 'subtask' | 'bug';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

/**
 * A repeating task's rule. The next instance is generated server-side when the
 * current one enters a done column, and the rule moves onto it — so this always
 * describes the open instance of the series.
 */
export interface TaskRecurrence {
  id: string;
  /** daily | weekly | monthly | yearly */
  frequency: string;
  /** Repeat every N periods. */
  interval: number;
  /** Total instances the series may produce; absent = unbounded. */
  count?: number;
  /** No instance is scheduled past this date; absent = unbounded. */
  until?: string;
  /** Instances produced so far — what `count` is measured against. */
  occurrences: number;
  active: boolean;
}

/** `count` and `until` are mutually exclusive; the service rejects both. */
export interface SetRecurrenceInput {
  frequency: string;
  interval?: number;
  count?: number;
  until?: string;
  active?: boolean;
}

export interface TaskComment {
  id: string;
  authorId?: string;
  authorName?: string;
  /** Sanitized rendered HTML (server-derived from bodyJson). */
  body: string;
  /** Doc 20: sanitized TipTap JSON — feed to RichTextRenderer. */
  bodyJson?: TipTapDoc;
  /** Doc 20: emoji -> userId[]. */
  reactions?: Record<string, string[]>;
  createdAt: string;
}

export interface TaskAttachment {
  id: string;
  name: string;
  size?: number;
  url?: string;
}

/** Doc 30 — a typed edge in the dependency graph. */
export interface TaskDependencyRef {
  taskId: string;
  type: 'blocks' | 'relates_to' | 'duplicates';
}

export interface Task {
  id: string;
  key?: string;
  title: string;
  description?: string;
  type?: string;
  status: string;
  priority?: string;
  assigneeName?: string;
  assigneeId?: string;
  projectId?: string;
  sprintId?: string | null;
  epicId?: string | null;
  parentId?: string | null;
  /** Doc 30 — 0 for a top-level task; capped at 3 levels. */
  depth?: number;
  /** Doc 30 — lexorank ordering string; opaque, never client-computed. */
  orderKey?: string;
  storyPoints?: number;
  labels?: string[];
  startDate?: string | null;
  dueDate?: string | null;
  completedAt?: string | null;
  estimateHours?: number;
  remainingHours?: number;
  /** Doc 30 — this task's OWN logged-time cache (not the subtree total; see /rollup). */
  loggedHours?: number;
  blockedReason?: string;
  archivedAt?: string | null;
  /** Doc 30 — user ids watching this task. */
  watchers?: string[];
  /** Doc 30 — tasks this one depends on. */
  dependencies?: TaskDependencyRef[];
  /** Doc 30 — tasks that depend on this one. */
  dependents?: TaskDependencyRef[];
  subtasks?: Task[];
  /** Doc 23/30 W7 — per-tenant custom fields, validated server-side. */
  customFields?: Record<string, unknown>;
  /** The repeat rule, on task detail only — list rows do not carry it. */
  recurrence?: TaskRecurrence;
  checklist?: ChecklistItem[];
  comments?: TaskComment[];
  attachments?: TaskAttachment[];
  createdAt?: string;
  updatedAt?: string;
}

/** Doc 30 — GET /tasks/:id/rollup and GET /tasks/rollup?projectId= */
export interface TaskRollup {
  estimateHours: number;
  loggedHours: number;
  progress: number;
}

export interface MoveTaskInput {
  status: string;
  afterTaskId?: string;
  beforeTaskId?: string;
}

export interface AddTaskDependencyInput {
  taskId: string;
  type?: 'blocks' | 'relates_to' | 'duplicates';
}

export interface Sprint {
  id: string;
  name: string;
  goal?: string;
  /** planned | active | completed. */
  status: string;
  startDate?: string | null;
  endDate?: string | null;
}

export interface Epic {
  id: string;
  key?: string;
  name: string;
  status?: string;
  progress?: number;
}

export interface TaskQuery extends ListQuery {
  search?: string;
  status?: string;
  type?: string;
  projectId?: string;
  sprintId?: string;
  epicId?: string;
  /** Doc 30 filters. */
  assigneeId?: string;
  watcherId?: string;
  priority?: string;
  /** Comma-separated label names (OR). */
  labels?: string;
  parentId?: string;
  includeSubtasks?: boolean;
  dueBefore?: string;
  dueAfter?: string;
  overdue?: boolean;
  blocked?: boolean;
  archived?: boolean;
  /** "backlog" → tasks not in any sprint. */
  scope?: string;
  sort?: string;
}

// ── Employees (people directory / engagement) ──────────────────────────────────
// (doc 20) — trimmed @mention-picker candidate (RichTextEditor/MentionInput's `searchUsers`).
export interface MentionCandidate {
  id: string;
  name: string;
  avatarUrl?: string;
}

export interface Employee {
  id: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  avatarUrl?: string | null;
  /** Job title / designation. */
  title?: string;
  department?: string;
  location?: string;
  /** full_time | part_time | contractor | intern. */
  employmentType?: string;
  /** active | on_leave | notice | inactive. */
  status?: string;
  managerName?: string;
  skills?: string[];
  /** 0–100 — currently committed share of capacity. */
  allocationPct?: number;
  /** 0–100 — free capacity right now. */
  availabilityPct?: number;
  billable?: boolean;
  activeProjects?: number;
  /** 1–5 — latest performance rating, if any. */
  rating?: number;
  joinedAt?: string | null;
}

/** A project the employee is (or was) engaged on. */
export interface EmployeeProject {
  projectId: string;
  projectName?: string;
  client?: string;
  role?: string;
  allocationPct?: number;
  billable?: boolean;
  status?: string;
  startDate?: string | null;
  endDate?: string | null;
}

export interface PerformanceReview {
  id: string;
  /** e.g. "H1 2026". */
  period?: string;
  /** 1–5. */
  rating?: number;
  reviewer?: string;
  summary?: string;
  /** 0–100 — share of goals met. */
  goalsMet?: number;
  createdAt?: string;
}

export interface EmployeeFeedback {
  id: string;
  authorName?: string;
  /** praise | constructive | peer | manager. */
  type?: string;
  body: string;
  /** 1–5, optional. */
  rating?: number;
  createdAt: string;
}

export interface EmployeeTimelineEvent {
  id: string;
  /** joined | promoted | assigned | rolled_off | role_change | review | award. */
  action: string;
  title?: string;
  detail?: string;
  date: string;
}

export interface EmployeeListQuery extends ListQuery {
  search?: string;
  department?: string;
  skill?: string;
  status?: string;
  /** Sort key, prefix with `-` for descending (e.g. `-allocationPct`). */
  sort?: string;
}

// ── Capacity planning (resource allocation / forecast) ──────────────────────────
/** One person's allocation in a single planning bucket (week/month). */
export interface CapacityAllocation {
  /** ISO date of the bucket start. */
  period: string;
  /** 0–100+ — can exceed 100 when overallocated. */
  allocationPct: number;
}

/** A resource row for the calendar / heat map: one person across the horizon. */
export interface CapacityRow {
  userId: string;
  name?: string;
  title?: string;
  department?: string;
  skills?: string[];
  billable?: boolean;
  /** 0–100+ — current overall utilization. */
  utilizationPct?: number;
  /** 0–100 — free capacity right now. */
  availabilityPct?: number;
  /** Per-bucket allocation across the planning horizon. */
  periods?: CapacityAllocation[];
}

/** A person on the bench — under-allocated and available for staffing. */
export interface BenchEntry {
  userId: string;
  name?: string;
  title?: string;
  department?: string;
  skills?: string[];
  /** 0–100 — free capacity. */
  availabilityPct?: number;
  /** ISO date the person frees up. */
  availableFrom?: string | null;
  /** Consecutive days on the bench. */
  benchDays?: number;
}

/** Demand vs. capacity for a single bucket on the forecast horizon. */
export interface ForecastPoint {
  /** ISO date of the bucket start. */
  period: string;
  label?: string;
  /** FTE of committed/pipeline demand. */
  demand: number;
  /** FTE of available capacity. */
  capacity: number;
}

export interface CapacitySummary {
  headcount?: number;
  /** 0–100 — average utilization across the pool. */
  avgUtilizationPct?: number;
  /** 0–100 — average free capacity. */
  availablePct?: number;
  /** People over 100% allocation. */
  overallocated?: number;
  /** People on the bench. */
  benchCount?: number;
}

export interface CapacityQuery extends ListQuery {
  department?: string;
  skill?: string;
  /** Inclusive ISO date range for the planning horizon. */
  from?: string;
  to?: string;
  /** week | month bucket granularity. */
  granularity?: string;
}

// ── Sales (CRM pipeline / deals) ────────────────────────────────────────────────
export interface Deal {
  id: string;
  name: string;
  /** Company / client account. */
  account?: string;
  contactName?: string;
  /** Pipeline stage key (lead | qualified | proposal | negotiation | won | lost…). */
  stage: string;
  /** open | won | lost. */
  status?: string;
  amount?: number;
  currency?: string;
  /** 0–100 win probability. */
  probability?: number;
  ownerName?: string;
  source?: string;
  expectedCloseDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface DealMember {
  id: string;
  userId?: string;
  name?: string;
  email?: string;
  /** owner | contributor | approver. */
  role?: string;
  avatarUrl?: string | null;
}

export interface DealActivity {
  id: string;
  /** call | email | meeting | note | stage_change. */
  action: string;
  actorName?: string;
  detail?: string;
  createdAt: string;
}

export interface DealTimelineEvent {
  id: string;
  title: string;
  detail?: string;
  /** milestone | stage | contract. */
  type?: string;
  date: string;
  status?: string;
}

/** One column of the pipeline with its aggregate value/count. */
export interface PipelineStage {
  key: string;
  label?: string;
  value?: number;
  count?: number;
}

export interface SalesForecastPoint {
  period: string;
  label?: string;
  /** Probability-weighted (committed) pipeline. */
  committed: number;
  /** Total / best-case pipeline. */
  bestCase: number;
  /** Target / quota for the period. */
  quota?: number;
}

export interface RevenuePoint {
  period: string;
  label?: string;
  won: number;
  target?: number;
}

// ── Deal governance (commercial approvals) — Step 17 ────────────────────────────
export interface GovernanceApproval {
  id: string;
  /** e.g. "Commercial review", "Finance", "Legal". */
  stage: string;
  approverName?: string;
  /** pending | approved | rejected | skipped. */
  status: string;
  decidedAt?: string | null;
  note?: string;
  order?: number;
}

export interface GovernanceRisk {
  id: string;
  title: string;
  /** low | medium | high | critical. */
  severity?: string;
  likelihood?: string;
  mitigation?: string;
  owner?: string;
  /** open | mitigated | accepted. */
  status?: string;
}

export interface ComplianceCheck {
  id: string;
  label: string;
  /** pass | fail | pending | na. */
  status: string;
  detail?: string;
}

export interface DealGovernance {
  dealId: string;
  // Commercial / cost / margin
  contractValue?: number;
  currency?: string;
  cost?: number;
  /** 0–100 (%). */
  margin?: number;
  marginAmount?: number;
  paymentTerms?: string;
  discountPct?: number;
  // Workflow state
  /** draft | in_review | approved | rejected. */
  workflowStatus?: string;
  approvals?: GovernanceApproval[];
  risks?: GovernanceRisk[];
  compliance?: ComplianceCheck[];
}

export interface DealListQuery extends ListQuery {
  search?: string;
  stage?: string;
  status?: string;
  sort?: string;
}

// ── Work Breakdown Structure (project planning) — Step 16 ───────────────────────
export interface WbsPlan {
  id: string;
  projectId?: string;
  projectName?: string;
  name: string;
  /** draft | in_review | approved | rejected. */
  status?: string;
  version?: string;
  totalCost?: number;
  totalHours?: number;
  currency?: string;
  startDate?: string | null;
  endDate?: string | null;
  submittedBy?: string;
  approvedBy?: string;
  approvedAt?: string | null;
  updatedAt?: string;
}

export interface Milestone {
  id: string;
  name: string;
  status?: string;
  dueDate?: string | null;
  /** 0–100. */
  progress?: number;
}

export interface WbsTask {
  id: string;
  /** Outline number, e.g. "1.2.3". */
  wbsCode?: string;
  name: string;
  milestoneId?: string | null;
  parentId?: string | null;
  ownerName?: string;
  status?: string;
  hours?: number;
  cost?: number;
  currency?: string;
  startDate?: string | null;
  endDate?: string | null;
  /** ids of tasks this one depends on. */
  dependsOn?: string[];
  /** resource / role names assigned. */
  resources?: string[];
}

export interface WbsDependency {
  id: string;
  fromTaskId: string;
  toTaskId: string;
  /** FS | SS | FF | SF. */
  type?: string;
}

export interface WbsResource {
  id: string;
  name?: string;
  role?: string;
  allocationPct?: number;
  hours?: number;
  cost?: number;
}

export interface WbsListQuery extends ListQuery {
  projectId?: string;
  status?: string;
}

// ── Help center (Step 21) ──────────────────────────────────────────────────────
export interface HelpTicket {
  id: string;
  subject: string;
  body?: string;
  /** open | pending | resolved | closed. */
  status: string;
  priority?: string;
  category?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface HelpTicketInput {
  subject: string;
  body?: string;
  category?: string;
  priority?: string;
}

// ── Collaboration (doc 20) — rich-text comments, shared across help/task/project. ──
/** Opaque, sanitized-server-side TipTap JSON document. Treat as a black box on the client beyond feeding it to RichTextEditor/RichTextRenderer. */
export type TipTapDoc = { type: string; content?: unknown[]; [key: string]: unknown };

export interface TicketComment {
  id: string;
  authorId?: string;
  authorName?: string;
  /** Sanitized rendered HTML (server-derived from bodyJson). */
  body: string;
  bodyJson: TipTapDoc;
  /** web | email. */
  source: string;
  /** emoji -> userId[]. */
  reactions: Record<string, string[]>;
  internal: boolean;
  createdAt: string;
}

export interface AddTicketCommentInput {
  bodyJson: TipTapDoc;
  internal?: boolean;
  source?: 'web' | 'email';
}

// ── Talentory (talent / skills / L&D) — Step 22 ─────────────────────────────────
export interface TalentSkill {
  id: string;
  name: string;
  category?: string;
  /** 1–5 proficiency. */
  level?: number;
  endorsements?: number;
  verified?: boolean;
}

export interface SkillClaim {
  id: string;
  skill: string;
  level?: number;
  /** pending | approved | rejected. */
  status: string;
  evidence?: string;
  submittedAt: string;
  reviewer?: string;
}

export interface LearningItem {
  id: string;
  title: string;
  provider?: string;
  /** course | path | certification. */
  type?: string;
  /** not_started | in_progress | completed. */
  status?: string;
  /** 0–100. */
  progress?: number;
  durationHours?: number;
  skill?: string;
}

export interface JobRole {
  id: string;
  name: string;
  level?: string;
  description?: string;
  requiredSkills?: string[];
  /** The user's current role. */
  current?: boolean;
}

export interface Competency {
  id: string;
  name: string;
  category?: string;
  /** 1–5 target / current proficiency. */
  target?: number;
  current?: number;
}

export interface Assessment {
  id: string;
  name: string;
  /** quiz | review | certification. */
  type?: string;
  /** scheduled | in_progress | completed. */
  status: string;
  /** 0–100. */
  score?: number;
  dueDate?: string | null;
  completedAt?: string | null;
}

export interface TalentProgress {
  skillsVerified?: number;
  skillsTotal?: number;
  competenciesMet?: number;
  competenciesTotal?: number;
  learningCompleted?: number;
  learningInProgress?: number;
  assessmentsPassed?: number;
  /** 0–100 readiness for the target role. */
  roleReadiness?: number;
}

// ── Global search (Step 23) ─────────────────────────────────────────────────────
export type SearchEntityType = 'project' | 'employee' | 'task' | 'deal' | 'document';

export interface SearchHit {
  id: string;
  /** A {@link SearchEntityType}. */
  type: string;
  title: string;
  subtitle?: string;
  url?: string;
  snippet?: string;
}

export interface SearchResults {
  query: string;
  hits: SearchHit[];
  total?: number;
}

export interface SearchQuery extends ListQuery {
  q: string;
  type?: string;
}

// ── Saved views (doc 18) ────────────────────────────────────────────────────
export interface SavedView {
  id: string;
  entity: string;
  name: string;
  state: Record<string, unknown>;
  shared: boolean;
  isDefault: boolean;
  personal: boolean;
  createdAt: string;
}

export interface SavedViewInput {
  entity: string;
  name: string;
  state: Record<string, unknown>;
  shared?: boolean;
  isDefault?: boolean;
}

export type SavedViewUpdate = Partial<Omit<SavedViewInput, 'entity'>>;

// ── Favorites / pinning (doc 20 FR4) ────────────────────────────────────────
export interface Favorite {
  id: string;
  entityType: string;
  entityId: string;
  label?: string;
  href?: string;
  createdAt: string;
}

export interface CreateFavoriteInput {
  entityType: string;
  entityId: string;
  label?: string;
  href?: string;
}

// ── Import pipeline (doc 18) ────────────────────────────────────────────────
export interface ImportField {
  key: string;
  label: string;
  required?: boolean;
  aliases?: string[];
}

export interface ImportJob {
  id: string;
  tenantId: string;
  entity: string;
  status: string;
  filename?: string | null;
  totalRows: number;
  mapping?: Record<string, string> | null;
  dedupeStrategy: string;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
}

export interface ImportStartResult {
  job: ImportJob;
  fields: ImportField[];
  detectedMapping: Record<string, string>;
  sample: Record<string, string>[];
  duplicatesInFile: number;
}

export interface ImportValidateResult {
  total: number;
  valid: number;
  invalid: number;
  dryRun: { creates: number; updates: number; skips: number };
}

export interface ImportCommitResult {
  jobId: string;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  status: string;
}

// ── AI assistant (Step 24) ──────────────────────────────────────────────────────
export interface AssistantMessage {
  /** user | assistant | system. */
  role: string;
  content: string;
}

export interface AssistantSource {
  title: string;
  url?: string;
}

export interface AssistantReply {
  message: AssistantMessage;
  sources?: AssistantSource[];
}

export interface AssistantRequest {
  messages: AssistantMessage[];
  /** Tool hint: summary | tasks | email | meeting | search. */
  tool?: string;
  context?: Record<string, unknown>;
}

// ── Platform health / monitoring (Admin) ───────────────────────────────────────
export interface ServiceHealth {
  /** Service id/name, e.g. "identity-service". */
  name: string;
  /** up | degraded | down | unknown. */
  status: string;
  /** Round-trip latency in ms, if measured. */
  latencyMs?: number;
  version?: string;
  /** Uptime in seconds, if reported. */
  uptime?: number;
  message?: string;
  checkedAt?: string;
  /** DEPLOY_PROFILE this instance reported (azure | fallback | local), doc 10. Absent for pre-doc-10 services. */
  profile?: string;
}

export interface PlatformHealth {
  /** Overall rollup: up | degraded | down. */
  status: string;
  services: ServiceHealth[];
  checkedAt?: string;
  /** The gateway's own DEPLOY_PROFILE (doc 10). */
  profile?: string;
}

// ── CRM (Leads · Contacts · Companies · Activities) ─────────────────────────────
// Maps to the gateway `crm` upstream (`/crm/leads`, `/crm/contacts`,
// `/crm/companies`, `/crm/activities`). Deals/opportunities live in the Sales
// Service (see {@link Deal}); CRM activities cross-reference any of these.

export interface Lead {
  id: string;
  name: string;
  company?: string;
  title?: string;
  email?: string;
  phone?: string;
  /** new | contacted | qualified | unqualified | converted. */
  status: string;
  /** web | referral | event | outbound | partner… */
  source?: string;
  ownerName?: string;
  /** 0–100 lead score. */
  score?: number;
  /** Estimated deal value if converted. */
  value?: number;
  currency?: string;
  tags?: string[];
  lastActivityAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
  /** Doc 23 — validated against the tenant's `leads` field definitions. */
  customFields?: Record<string, unknown>;
}

export interface Contact {
  id: string;
  firstName?: string;
  lastName?: string;
  /** Full name — server may send a composed name or the parts above. */
  name?: string;
  email?: string;
  phone?: string;
  title?: string;
  company?: string;
  companyId?: string;
  ownerName?: string;
  /** active | inactive | lead. */
  status?: string;
  tags?: string[];
  avatarUrl?: string | null;
  lastActivityAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Company {
  id: string;
  name: string;
  domain?: string;
  website?: string;
  industry?: string;
  /** Headcount band, e.g. "1-10", "51-200", "1000+". */
  size?: string;
  location?: string;
  ownerName?: string;
  /** prospect | customer | partner | churned. */
  status?: string;
  contactCount?: number;
  dealCount?: number;
  annualRevenue?: number;
  currency?: string;
  tags?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CrmActivity {
  id: string;
  /** call | email | meeting | note | task. */
  type: string;
  subject?: string;
  detail?: string;
  /** inbound | outbound. */
  direction?: string;
  /** done | open | overdue | scheduled. */
  status?: string;
  ownerName?: string;
  /** What the activity is attached to: lead | contact | company | deal. */
  relatedType?: string;
  relatedId?: string;
  relatedName?: string;
  dueDate?: string | null;
  createdAt: string;
}

export interface CrmTimelineEvent {
  id: string;
  title: string;
  detail?: string;
  type?: string;
  date: string;
  status?: string;
}

export interface LeadInput {
  name: string;
  company?: string;
  title?: string;
  email?: string;
  phone?: string;
  status?: string;
  source?: string;
  value?: number;
  currency?: string;
}

export interface ContactInput {
  firstName?: string;
  lastName?: string;
  name?: string;
  email?: string;
  phone?: string;
  title?: string;
  company?: string;
  companyId?: string;
  status?: string;
}

export interface CompanyInput {
  name: string;
  domain?: string;
  website?: string;
  industry?: string;
  size?: string;
  location?: string;
  status?: string;
}

export interface CrmActivityInput {
  type: string;
  subject?: string;
  detail?: string;
  direction?: string;
  status?: string;
  relatedType?: string;
  relatedId?: string;
  dueDate?: string | null;
}

/** Result of converting a lead into a contact (and optionally a deal). */
export interface LeadConversion {
  leadId: string;
  contactId?: string;
  companyId?: string;
  dealId?: string;
}

export interface LeadListQuery extends ListQuery {
  search?: string;
  status?: string;
  source?: string;
  sort?: string;
  /** Serialized AND/OR advanced filter (doc 18 FilterBuilder). */
  adv?: string;
}

export interface ContactListQuery extends ListQuery {
  search?: string;
  status?: string;
  companyId?: string;
  sort?: string;
}

export interface CompanyListQuery extends ListQuery {
  search?: string;
  status?: string;
  industry?: string;
  sort?: string;
}

export interface CrmActivityListQuery extends ListQuery {
  search?: string;
  type?: string;
  relatedType?: string;
  relatedId?: string;
  sort?: string;
}

/** Common shape for list endpoints with pagination. */
export interface ListQuery {
  page?: number;
  pageSize?: number;
  /**
   * Server sort key, `-field` prefix for descending (e.g. `-createdAt`) —
   * mirrors every service's `parseSort` allowlist (doc 12). Omit for the
   * service's default order.
   */
  sort?: string;
  /** Cursor-mode paging (audit/notifications, doc 12): opaque keyset cursor. */
  cursor?: string;
  /** Cursor-mode page size; presence (with or without `cursor`) selects cursor mode. */
  limit?: number;
  [key: string]: string | number | boolean | undefined;
}

/** A single keyset-paginated page (doc 12) — see `ResponseMeta.cursor`. */
export interface CursorResult<T> {
  items: T[];
  cursor: CursorMeta;
}

// ── Billing (Plans · Subscriptions · Invoices · Payments) ───────────────────────
// Maps to the gateway `billing` upstream (`/billing/*`). A PLATFORM domain: the
// plan catalogue is global and subscriptions/invoices/payments reference the
// customer tenant being billed. All money is in integer minor units (cents).

export interface Plan {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  /** free | starter | pro | enterprise. */
  tier: string;
  /** month | year. */
  interval: string;
  priceCents: number;
  currency: string;
  features: string[];
  seats?: number | null;
  trialDays: number;
  isPublic: boolean;
  /** active | archived. */
  status: string;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Subscription {
  id: string;
  customerTenantId: string;
  customerName?: string | null;
  planId: string;
  planCode?: string | null;
  /** trialing | active | past_due | cancelled | expired. */
  status: string;
  quantity: number;
  currency: string;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  trialEndsAt?: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt?: string | null;
  startedAt?: string;
  plan?: Plan;
  createdAt?: string;
  updatedAt?: string;
}

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitCents: number;
  amountCents: number;
}

export interface Invoice {
  id: string;
  number: string;
  customerTenantId: string;
  customerName?: string | null;
  subscriptionId?: string | null;
  /** draft | open | paid | void | uncollectible. */
  status: string;
  currency: string;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  amountPaidCents: number;
  lineItems?: InvoiceLineItem[] | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  issuedAt?: string | null;
  dueAt?: string | null;
  paidAt?: string | null;
  payments?: Payment[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Payment {
  id: string;
  customerTenantId: string;
  customerName?: string | null;
  invoiceId?: string | null;
  amountCents: number;
  currency: string;
  /** pending | succeeded | failed | refunded. */
  status: string;
  /** card | ach | wire | paypal | manual. */
  method: string;
  reference?: string | null;
  failureReason?: string | null;
  processedAt?: string | null;
  createdAt?: string;
}

export interface PlanInput {
  code: string;
  name: string;
  description?: string;
  tier?: string;
  interval?: string;
  priceCents?: number;
  currency?: string;
  features?: string[];
  seats?: number;
  trialDays?: number;
  isPublic?: boolean;
  sortOrder?: number;
}

export interface SubscriptionInput {
  customerTenantId: string;
  customerName?: string;
  planId: string;
  quantity?: number;
  status?: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
  trialEndsAt?: string;
}

export interface InvoiceInput {
  customerTenantId: string;
  customerName?: string;
  subscriptionId?: string;
  currency?: string;
  lineItems: { description: string; quantity?: number; unitCents: number }[];
  taxCents?: number;
  periodStart?: string;
  periodEnd?: string;
  dueAt?: string;
}

export interface PaymentInput {
  customerTenantId: string;
  customerName?: string;
  invoiceId?: string;
  amountCents: number;
  currency?: string;
  method?: string;
  status?: string;
  reference?: string;
}

export interface PlanListQuery extends ListQuery {
  search?: string;
  tier?: string;
  status?: string;
  sort?: string;
}

export interface SubscriptionListQuery extends ListQuery {
  search?: string;
  status?: string;
  customerTenantId?: string;
  planId?: string;
  sort?: string;
}

/** Revenue/churn summary computed in SQL over the full subscription population (doc 15). */
export interface BillingMetricsSummary {
  mrrCents: number;
  arrCents: number;
  currency: string;
  activeCount: number;
  /** 0-100, one decimal place. */
  churnRate: number;
  /** Subscription counts by lowercase status (active/trialing/past_due/cancelled/expired). */
  statusCounts: Record<string, number>;
}

/** Doc 27 — credit note issued against an invoice. */
export interface CreditNote {
  id: string;
  number: string;
  customerTenantId: string;
  invoiceId?: string | null;
  status: string;
  amountCents: number;
  currency: string;
  reason?: string | null;
  issuedAt?: string | null;
  appliedAt?: string | null;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceListQuery extends ListQuery {
  search?: string;
  status?: string;
  customerTenantId?: string;
  sort?: string;
}

export interface PaymentListQuery extends ListQuery {
  search?: string;
  status?: string;
  customerTenantId?: string;
  invoiceId?: string;
  sort?: string;
}

// ── Platform Config (Feature Flags · Licenses) ──────────────────────────────────
// Maps to the gateway `featureFlags` upstream (`/platform/feature-flags`,
// `/platform/licenses`). PLATFORM domain: global flags with per-tenant
// overrides, and licenses issued to customer tenants.

export interface FeatureFlag {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  /** boolean | percentage | multivariate. */
  type: string;
  enabled: boolean;
  rolloutPercentage: number;
  /** active | archived. */
  status: string;
  category?: string | null;
  tags?: string[];
  overrideCount?: number;
  overrides?: FlagOverride[];
  createdAt?: string;
  updatedAt?: string;
}

export interface FlagOverride {
  id: string;
  flagId: string;
  tenantId: string;
  enabled: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface License {
  id: string;
  key: string;
  customerTenantId: string;
  customerName?: string | null;
  /** trial | standard | enterprise | oem. */
  type: string;
  /** active | suspended | expired | revoked. */
  status: string;
  product?: string | null;
  seats?: number | null;
  features: string[];
  issuedAt?: string;
  expiresAt?: string | null;
  revokedAt?: string | null;
  notes?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface FeatureFlagInput {
  key: string;
  name: string;
  description?: string;
  type?: string;
  enabled?: boolean;
  rolloutPercentage?: number;
  category?: string;
  tags?: string[];
}

export interface LicenseInput {
  customerTenantId: string;
  customerName?: string;
  type?: string;
  product?: string;
  seats?: number;
  features?: string[];
  expiresAt?: string;
  notes?: string;
}

export interface FlagEvaluation {
  key: string;
  enabled: boolean;
  /** default | override. */
  source: string;
}

export interface FeatureFlagListQuery extends ListQuery {
  search?: string;
  status?: string;
  category?: string;
  sort?: string;
}

export interface LicenseListQuery extends ListQuery {
  search?: string;
  status?: string;
  type?: string;
  customerTenantId?: string;
  sort?: string;
}

// ── API Management (Clients · Keys) ─────────────────────────────────────────────
// Maps to the gateway `apiManagement` upstream (`/api-management/*`). Named
// `ApiClientApp` to avoid colliding with the SDK's own `ApiClient` HTTP class.
// Secrets are never returned except the one-time `key` on creation/rotation.

export interface ApiClientApp {
  id: string;
  name: string;
  description?: string | null;
  ownerEmail?: string | null;
  website?: string | null;
  customerTenantId?: string | null;
  customerName?: string | null;
  /** active | suspended. */
  status: string;
  keyCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiKey {
  id: string;
  name: string;
  clientId?: string | null;
  /** Non-secret display prefix, e.g. "rck_live". */
  prefix: string;
  last4: string;
  /** Masked display form, e.g. "rck_live_••••a1b2" (never the real secret). */
  maskedKey: string;
  /** live | test. */
  env: string;
  scopes: string[];
  /** active | revoked | expired. */
  status: string;
  rateLimitPerMin: number;
  customerTenantId?: string | null;
  expiresAt?: string | null;
  lastUsedAt?: string | null;
  requestCount: number;
  createdAt?: string;
  revokedAt?: string | null;
}

/** Returned only on create/rotate — carries the plaintext secret exactly once. */
export interface ApiKeyWithSecret extends ApiKey {
  key: string;
}

export interface ApiClientInput {
  name: string;
  description?: string;
  ownerEmail?: string;
  website?: string;
  customerTenantId?: string;
  customerName?: string;
}

export interface ApiKeyInput {
  name: string;
  clientId?: string;
  env?: string;
  scopes?: string[];
  rateLimitPerMin?: number;
  customerTenantId?: string;
  expiresAt?: string;
}

export interface ApiClientListQuery extends ListQuery {
  search?: string;
  status?: string;
  customerTenantId?: string;
  sort?: string;
}

export interface ApiKeyListQuery extends ListQuery {
  search?: string;
  status?: string;
  env?: string;
  clientId?: string;
  sort?: string;
}

// ── Webhooks (doc 26) ─────────────────────────────────────────────────────────

export interface WebhookEndpoint {
  id: string;
  tenantId: string;
  name: string;
  url: string;
  active: boolean;
  failureCount: number;
  disabledAt?: string | null;
  subscriptions: { eventName: string }[];
  createdAt?: string;
  updatedAt?: string;
}

/** Returned only on create — carries the plaintext secret exactly once. */
export interface WebhookEndpointWithSecret extends WebhookEndpoint {
  secret: string;
}

export interface WebhookDelivery {
  id: string;
  endpointId: string;
  eventName: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'RETRYING';
  responseCode?: number | null;
  responseBody?: string | null;
  attempts: number;
  nextRetryAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateWebhookEndpointInput {
  name: string;
  url: string;
  events?: string[];
}

export interface UpdateWebhookEndpointInput {
  name?: string;
  url?: string;
  active?: boolean;
  events?: string[];
}

// ── Releases (Releases · Changelog · Deployments) ───────────────────────────────
// Maps to the gateway `releases` upstream (`/releases/*` and `/deployments/*`).
// PLATFORM domain: releases are platform-wide, not tenant-scoped.

export interface ReleaseItem {
  id: string;
  releaseId: string;
  /** feature | improvement | fix | breaking | security. */
  type: string;
  title: string;
  description?: string | null;
  area?: string | null;
  sortOrder: number;
  createdAt?: string;
}

export interface Release {
  id: string;
  version: string;
  name?: string | null;
  /** draft | scheduled | released | rolled_back. */
  status: string;
  /** stable | beta | alpha. */
  channel: string;
  notes?: string | null;
  isCurrent: boolean;
  scheduledFor?: string | null;
  releasedAt?: string | null;
  items?: ReleaseItem[];
  itemCount?: number;
  deploymentCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Deployment {
  id: string;
  releaseId?: string | null;
  version: string;
  /** dev | staging | production. */
  environment: string;
  /** pending | in_progress | succeeded | failed | rolled_back. */
  status: string;
  notes?: string | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  deployedBy?: string | null;
  createdAt?: string;
}

export interface ReleaseInput {
  version: string;
  name?: string;
  channel?: string;
  notes?: string;
  scheduledFor?: string;
}

export interface ReleaseItemInput {
  type?: string;
  title: string;
  description?: string;
  area?: string;
  sortOrder?: number;
}

export interface DeploymentInput {
  version: string;
  environment: string;
  releaseId?: string;
  status?: string;
  notes?: string;
}

export interface ReleaseListQuery extends ListQuery {
  search?: string;
  status?: string;
  channel?: string;
  sort?: string;
}

export interface DeploymentListQuery extends ListQuery {
  search?: string;
  environment?: string;
  status?: string;
  releaseId?: string;
  sort?: string;
}

// ── Knowledge Base (Categories · Articles) ──────────────────────────────────────
// Maps to the gateway `knowledgeBase` upstream (`/knowledge-base/*`). PLATFORM
// domain: help-center content is platform-wide, not tenant-scoped.

export interface KbCategory {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  icon?: string | null;
  sortOrder: number;
  articleCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface KbArticle {
  id: string;
  title: string;
  slug: string;
  summary?: string | null;
  body: string;
  /** draft | published | archived. */
  status: string;
  categoryId?: string | null;
  /** Joined category summary when included by the API. */
  category?: { name: string; slug: string } | null;
  tags?: string[];
  authorName?: string | null;
  isFeatured: boolean;
  views: number;
  helpfulCount: number;
  notHelpfulCount: number;
  publishedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface KbCategoryInput {
  name: string;
  slug?: string;
  description?: string;
  icon?: string;
  sortOrder?: number;
}

export interface KbArticleInput {
  title: string;
  slug?: string;
  summary?: string;
  body: string;
  categoryId?: string;
  tags?: string[];
  authorName?: string;
  isFeatured?: boolean;
}

export interface KbArticleListQuery extends ListQuery {
  search?: string;
  status?: string;
  categoryId?: string;
  sort?: string;
}

// ── Operations (Jobs · Storage) ─────────────────────────────────────────────────
// Maps to the gateway `ops` upstream (`/jobs/*` and `/storage/*`). PLATFORM
// domain (not tenant-scoped).

export interface JobRun {
  id: string;
  jobId: string;
  /** running | succeeded | failed. */
  status: string;
  startedAt?: string;
  finishedAt?: string | null;
  durationMs?: number | null;
  message?: string | null;
  createdAt?: string;
}

export interface Job {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  /** Cron expression. */
  schedule?: string | null;
  queue?: string | null;
  /** enabled | disabled | paused. */
  status: string;
  lastRunAt?: string | null;
  lastStatus?: string | null;
  runCount?: number;
  runs?: JobRun[];
  createdAt?: string;
  updatedAt?: string;
}

export interface StorageObject {
  id: string;
  bucketId: string;
  key: string;
  sizeBytes: number;
  contentType?: string | null;
  etag?: string | null;
  lastModified?: string;
  createdAt?: string;
}

export interface StorageBucket {
  id: string;
  name: string;
  slug: string;
  /** azure_blob | s3 | local. */
  provider: string;
  region?: string | null;
  isPublic: boolean;
  /** active | archived. */
  status: string;
  objectCount: number;
  totalBytes: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface JobInput {
  name: string;
  slug?: string;
  description?: string;
  schedule?: string;
  queue?: string;
}

export interface StorageBucketInput {
  name: string;
  slug?: string;
  provider?: string;
  region?: string;
  isPublic?: boolean;
}

export interface StorageObjectInput {
  key: string;
  sizeBytes: number;
  contentType?: string;
  etag?: string;
}

export interface JobListQuery extends ListQuery {
  search?: string;
  status?: string;
  sort?: string;
}

export interface StorageBucketListQuery extends ListQuery {
  search?: string;
  status?: string;
  provider?: string;
  sort?: string;
}

/** A user's personal sticky note (doc 15). Tenant+user scoped; owner-only. */
export interface Note {
  id: string;
  text: string;
  color: string;
  category: string;
  status: string;
  archived: boolean;
  order: number;
  createdAt?: string;
  updatedAt: string;
}

export interface NoteInput {
  text?: string;
  color?: string;
  category?: string;
  status?: string;
}

export interface NoteUpdateInput {
  text?: string;
  color?: string;
  category?: string;
  status?: string;
  archived?: boolean;
  order?: number;
}

// ── Observability (admin Queues / System Logs pages, doc 09) ────────────────────

export interface QueueJobCounts {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

export interface DeadLetterNotification {
  id: string;
  tenantId: string;
  channel: string;
  userId?: string | null;
  attempts: number;
  lastError?: string | null;
  updatedAt: string;
}

export interface QueueStats {
  /** sync | bullmq. */
  driver: string;
  /** null on the sync driver — no durable queue to measure. */
  depth: QueueJobCounts | null;
  deadLetterCount: number;
  recentDeadLetters: DeadLetterNotification[];
}

// ── Notification Preferences (doc 22) ──

export type NotificationPreferenceMode = 'immediate' | 'digest_daily' | 'digest_weekly' | 'off';

export interface NotificationPreference {
  category: string;
  channel: string;
  mode: NotificationPreferenceMode;
}

export interface LogQuery {
  q?: string;
  service?: string;
  level?: string;
  correlationId?: string;
  since?: string;
  limit?: number;
  [key: string]: string | number | boolean | undefined;
}

export interface LogEntry {
  time: string;
  level: string;
  service?: string;
  correlationId?: string;
  tenantId?: string;
  userId?: string;
  message: string;
  raw: Record<string, unknown>;
}

export interface LogQueryResult {
  /** False when no log backend is configured — an honest empty state. */
  configured: boolean;
  /** loki | azure-log-analytics | none. */
  driver: string;
  entries: LogEntry[];
}

// ── File attachments (doc 19) ──
// One shape shared by every business module's attachment proxy (project,
// task, help.ticket, crm.lead/contact/company) — the row itself is owned by
// ops-service; each module's own endpoint just forwards it.
export interface Attachment {
  id: string;
  entityType: string;
  entityId: string;
  displayName: string;
  contentType: string | null;
  sizeBytes: number;
  uploadedBy: string | null;
  scanStatus: 'PENDING' | 'CLEAN' | 'INFECTED';
  createdAt: string;
}

export interface AttachmentDownloadUrl {
  url: string;
  attachment: Attachment;
}

export interface StorageUsage {
  usedBytes: number;
  quotaBytes: number;
  objectCount: number;
}

// ── Custom fields platform (doc 23) — metadata-service ──
// v1 wires only the `leads` entity end-to-end; the registry lists all 8
// target entities (contacts/companies/deals/projects/tasks/tickets/employees
// follow the same shape once their owning services adopt it).
export type CustomFieldType =
  | 'TEXT'
  | 'NUMBER'
  | 'DECIMAL'
  | 'DATE'
  | 'DATETIME'
  | 'BOOLEAN'
  | 'PICKLIST_SINGLE'
  | 'PICKLIST_MULTI'
  | 'EMAIL'
  | 'URL'
  | 'PHONE'
  | 'USER_REFERENCE';

export interface MetadataEntityDefinition {
  key: string;
  label: string;
  sortOrder: number;
}

export interface FieldValidationRule {
  regex?: string;
  min?: number;
  max?: number;
  minLength?: number;
  maxLength?: number;
}

export interface PicklistValueOption {
  id: string;
  value: string;
  label: string;
  order: number;
  active: boolean;
}

export interface FieldDefinition {
  id: string;
  tenantId: string;
  entityKey: string;
  key: string;
  label: string;
  helpText?: string | null;
  type: CustomFieldType;
  required: boolean;
  defaultValue?: unknown;
  validation?: FieldValidationRule | null;
  archived: boolean;
  order: number;
  version: number;
  picklist?: { id: string; values: PicklistValueOption[] } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateFieldInput {
  key: string;
  label: string;
  helpText?: string;
  type: CustomFieldType;
  required?: boolean;
  defaultValue?: unknown;
  validation?: FieldValidationRule;
  picklistValues?: { value: string; label: string }[];
}

export interface UpdateFieldInput {
  label?: string;
  helpText?: string;
  required?: boolean;
  defaultValue?: unknown;
  validation?: FieldValidationRule;
  order?: number;
  expectedVersion?: number;
}

export interface LayoutSection {
  id: string;
  title: string;
  fieldKeys: string[];
}

export interface EntityLayout {
  tenantId: string;
  entityKey: string;
  sections: LayoutSection[];
}
