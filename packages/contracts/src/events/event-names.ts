/** Canonical event names. Namespaced by owning service: `<service>.<entity>.<action>`. */
export const EventName = {
  // identity-service
  UserCreated: 'identity.user.created',
  UserUpdated: 'identity.user.updated',
  PasswordChanged: 'identity.user.password_changed',
  EmailVerified: 'identity.user.email_verified',
  UserLoggedIn: 'identity.user.logged_in',
  UserLoggedOut: 'identity.user.logged_out',
  MfaEnrolled: 'identity.user.mfa_enrolled',
  MfaDisabled: 'identity.user.mfa_disabled',
  SessionRevoked: 'identity.session.revoked',
  PasswordPolicyUpdated: 'identity.policy.password_updated',
  SessionPolicyUpdated: 'identity.policy.session_updated',
  InvitationCreated: 'identity.invitation.created',
  InvitationResent: 'identity.invitation.resent',
  InvitationRevoked: 'identity.invitation.revoked',
  InvitationAccepted: 'identity.invitation.accepted',
  // SSO & SCIM (doc 16)
  SsoLogin: 'identity.sso.login',
  SsoConnectionChanged: 'identity.sso.connection_changed',
  ScimProvisioned: 'identity.scim.provisioned',
  ScimUpdated: 'identity.scim.updated',
  ScimDeactivated: 'identity.scim.deactivated',

  // tenant-service
  TenantCreated: 'tenant.tenant.created',
  TenantUpdated: 'tenant.tenant.updated',
  TenantSuspended: 'tenant.tenant.suspended',
  TenantResumed: 'tenant.tenant.resumed',
  TenantArchived: 'tenant.tenant.archived',
  TenantDomainVerified: 'tenant.domain.verified',

  // authorization-service
  RoleAssigned: 'authorization.role.assigned',
  RoleUnassigned: 'authorization.role.unassigned',
  PermissionUpdated: 'authorization.permission.updated',
  GrantsChanged: 'authorization.grants.changed',
  AccessDenied: 'authorization.access.denied',
  AccessGranted: 'authorization.access.granted',
  OverrideGranted: 'authorization.override.granted',
  OverrideRevoked: 'authorization.override.revoked',
  DelegationCreated: 'authorization.delegation.created',
  DelegationRevoked: 'authorization.delegation.revoked',
  AccessRequestCreated: 'authorization.access_request.created',
  AccessRequestApproved: 'authorization.access_request.approved',
  AccessRequestRejected: 'authorization.access_request.rejected',

  // project-service
  ProjectCreated: 'project.project.created',
  ProjectUpdated: 'project.project.updated',
  ProjectArchived: 'project.project.archived',
  ProjectDeleted: 'project.project.deleted',
  ProjectStatusChanged: 'project.project.status_changed',
  MemberAssigned: 'project.member.assigned',
  MemberRemoved: 'project.member.removed',
  AttachmentUploaded: 'project.attachment.uploaded',
  CommentAdded: 'project.comment.added',
  EngagementAssigned: 'project.engagement.assigned',
  EngagementUpdated: 'project.engagement.updated',
  EngagementRemoved: 'project.engagement.removed',
  ProjectRequestSubmitted: 'project.request.submitted',
  ProjectRequestApproved: 'project.request.approved',
  ProjectRequestRejected: 'project.request.rejected',
  ProjectRequestCancelled: 'project.request.cancelled',

  // timesheet-service
  TimesheetCreated: 'timesheet.timesheet.created',
  TimesheetUpdated: 'timesheet.timesheet.updated',
  TimesheetSubmitted: 'timesheet.timesheet.submitted',
  TimesheetApproved: 'timesheet.timesheet.approved',
  TimesheetRejected: 'timesheet.timesheet.rejected',
  TimesheetDeleted: 'timesheet.timesheet.deleted',
  TimeEntryLogged: 'timesheet.entry.logged',
  TimesheetCommentAdded: 'timesheet.comment.added',
  BackdatedRequestCreated: 'timesheet.backdated_request.created',
  BackdatedRequestDecided: 'timesheet.backdated_request.decided',

  // sales-service
  DealCreated: 'sales.deal.created',
  DealUpdated: 'sales.deal.updated',
  DealStageChanged: 'sales.deal.stage_changed',
  DealWon: 'sales.deal.won',
  DealLost: 'sales.deal.lost',
  DealDeleted: 'sales.deal.deleted',
  DealMemberAssigned: 'sales.member.assigned',
  DealMemberRemoved: 'sales.member.removed',
  DealGovernanceApproved: 'sales.governance.approved',
  DealGovernanceRejected: 'sales.governance.rejected',

  // wbs-service
  WbsPlanCreated: 'wbs.plan.created',
  WbsPlanUpdated: 'wbs.plan.updated',
  WbsPlanSubmitted: 'wbs.plan.submitted',
  WbsPlanApproved: 'wbs.plan.approved',
  WbsPlanRejected: 'wbs.plan.rejected',
  WbsPlanDeleted: 'wbs.plan.deleted',
  WbsTaskCreated: 'wbs.task.created',
  WbsTaskUpdated: 'wbs.task.updated',
  WbsMilestoneCreated: 'wbs.milestone.created',
  WbsDependencyAdded: 'wbs.dependency.added',

  // employee-service
  EmployeeCreated: 'employee.employee.created',
  EmployeeUpdated: 'employee.employee.updated',
  EmployeeDeleted: 'employee.employee.deleted',
  EmployeeStatusChanged: 'employee.employee.status_changed',

  // task-service
  TaskCreated: 'task.task.created',
  TaskUpdated: 'task.task.updated',
  TaskMoved: 'task.task.moved',
  TaskDeleted: 'task.task.deleted',
  TaskCommentAdded: 'task.comment.added',
  SprintCreated: 'task.sprint.created',
  SprintUpdated: 'task.sprint.updated',
  EpicCreated: 'task.epic.created',
  EpicUpdated: 'task.epic.updated',

  // talentory-service
  SkillClaimSubmitted: 'talentory.claim.submitted',
  SkillClaimApproved: 'talentory.claim.approved',
  SkillClaimRejected: 'talentory.claim.rejected',
  AssessmentCompleted: 'talentory.assessment.completed',

  // help-service
  HelpTicketCreated: 'help.ticket.created',
  HelpTicketUpdated: 'help.ticket.updated',
  HelpTicketResolved: 'help.ticket.resolved',
  HelpTicketCommentAdded: 'help.ticket.comment_added',

  // crm-service
  LeadCreated: 'crm.lead.created',
  LeadUpdated: 'crm.lead.updated',
  LeadDeleted: 'crm.lead.deleted',
  LeadConverted: 'crm.lead.converted',
  ContactCreated: 'crm.contact.created',
  ContactUpdated: 'crm.contact.updated',
  ContactDeleted: 'crm.contact.deleted',
  CompanyCreated: 'crm.company.created',
  CompanyUpdated: 'crm.company.updated',
  CompanyDeleted: 'crm.company.deleted',
  CrmActivityLogged: 'crm.activity.logged',

  // billing-service
  PlanCreated: 'billing.plan.created',
  PlanUpdated: 'billing.plan.updated',
  SubscriptionCreated: 'billing.subscription.created',
  SubscriptionUpdated: 'billing.subscription.updated',
  SubscriptionCancelled: 'billing.subscription.cancelled',
  InvoiceCreated: 'billing.invoice.created',
  InvoiceUpdated: 'billing.invoice.updated',
  InvoicePaid: 'billing.invoice.paid',
  InvoiceVoided: 'billing.invoice.voided',
  PaymentRecorded: 'billing.payment.recorded',
  PaymentRefunded: 'billing.payment.refunded',
  PaymentFailed: 'billing.payment.failed',
  CheckoutSessionCreated: 'billing.checkout.created',
  CheckoutCompleted: 'billing.checkout.completed',
  CreditNoteIssued: 'billing.credit_note.issued',
  UsageRecorded: 'billing.usage.recorded',
  DunningAttempted: 'billing.dunning.attempted',
  TenantSuspendedByBilling: 'billing.tenant.suspended',

  // feature-flags-service (platform configuration)
  FeatureFlagCreated: 'platform.feature_flag.created',
  FeatureFlagUpdated: 'platform.feature_flag.updated',
  FeatureFlagToggled: 'platform.feature_flag.toggled',
  FeatureFlagDeleted: 'platform.feature_flag.deleted',
  /** Doc 22 — emitted when any flag or override changes; consumers invalidate caches. */
  FlagsChanged: 'platform.flags.changed',
  LicenseCreated: 'platform.license.created',
  LicenseUpdated: 'platform.license.updated',
  LicenseRevoked: 'platform.license.revoked',

  // api-management-service
  ApiClientCreated: 'apimanagement.client.created',
  ApiClientUpdated: 'apimanagement.client.updated',
  ApiKeyCreated: 'apimanagement.key.created',
  ApiKeyRevoked: 'apimanagement.key.revoked',
  // Webhooks (doc 26)
  WebhookEndpointCreated: 'apimanagement.webhook_endpoint.created',
  WebhookEndpointUpdated: 'apimanagement.webhook_endpoint.updated',
  WebhookEndpointDeleted: 'apimanagement.webhook_endpoint.deleted',
  WebhookDeliveryAttempted: 'apimanagement.webhook_delivery.attempted',
  WebhookEndpointDisabled: 'apimanagement.webhook_endpoint.disabled',

  // releases-service
  ReleaseCreated: 'releases.release.created',
  ReleaseUpdated: 'releases.release.updated',
  ReleasePublished: 'releases.release.published',
  ReleaseRolledBack: 'releases.release.rolled_back',
  DeploymentRecorded: 'releases.deployment.recorded',

  // knowledge-base-service
  KbCategoryCreated: 'knowledgebase.category.created',
  KbCategoryUpdated: 'knowledgebase.category.updated',
  KbArticleCreated: 'knowledgebase.article.created',
  KbArticleUpdated: 'knowledgebase.article.updated',
  KbArticlePublished: 'knowledgebase.article.published',

  // ops-service (jobs + storage + notes)
  JobCreated: 'ops.job.created',
  JobUpdated: 'ops.job.updated',
  JobRunRecorded: 'ops.job.run_recorded',
  StorageBucketCreated: 'ops.storage.bucket_created',
  NoteCreated: 'ops.note.created',
  NoteUpdated: 'ops.note.updated',
  NoteDeleted: 'ops.note.deleted',
  // Bulk actions & CSV export (doc 17)
  ExportRequested: 'ops.export.requested',
  ExportCompleted: 'ops.export.completed',
  ExportFailed: 'ops.export.failed',
  BulkActionApplied: 'ops.bulk.applied',
  // Entity import (doc 18) — emitted by the importing service on commit.
  ImportCompleted: 'ops.import.completed',
  ImportFailed: 'ops.import.failed',
  // File uploads & attachments (doc 19) — ops-service owns every attachment
  // row platform-wide; these fire once a scan verdict lands (never at upload
  // time, since the file is still PENDING until then).
  FileUploaded: 'ops.attachment.uploaded',
  FileDeleted: 'ops.attachment.deleted',
  FileInfected: 'ops.attachment.infected',

  // metadata-service (doc 23 — custom fields). Owning services bust their
  // compiled-definition cache when they observe this (v1 uses a 60s TTL rather
  // than a live subscriber; the event is emitted for the future event-bus wire).
  MetadataFieldsChanged: 'metadata.fields.changed',

  // notification-service
  NotificationRequested: 'notification.notification.requested',
  // Collaboration (doc 20): centralized mention fan-out. Owning services
  // (help/task/project comments) emit this on every structured @mention;
  // notification-service's ingestEvent() consumer records a Mention row and
  // raises the actual in-app/email notification.
  MentionCreated: 'notification.mention.created',

  // audit-service
  AuditLogCreated: 'audit.log.created',
  // Doc 28 — compliance
  DsrRequestCreated: 'compliance.dsr.created',
  DsrRequestCompleted: 'compliance.dsr.completed',
  ConsentRecorded: 'compliance.consent.recorded',
  LegalHoldCreated: 'compliance.hold.created',
  LegalHoldReleased: 'compliance.hold.released',

  // leave-service (doc 29)
  LeaveTypeCreated: 'leave.type.created',
  LeaveTypeUpdated: 'leave.type.updated',
  LeaveTypeDeleted: 'leave.type.deleted',
  LeaveRequestCreated: 'leave.request.created',
  LeaveRequestUpdated: 'leave.request.updated',
  LeaveRequestApproved: 'leave.request.approved',
  LeaveRequestRejected: 'leave.request.rejected',
  LeaveRequestCancelled: 'leave.request.cancelled',
  // attendance-service (doc 29)
  AttendanceCheckedIn: 'attendance.record.checked_in',
  AttendanceCheckedOut: 'attendance.record.checked_out',
  AttendanceRegularized: 'attendance.record.regularized',
  ShiftCreated: 'attendance.shift.created',
  ShiftUpdated: 'attendance.shift.updated',
  // performance-service (doc 29)
  GoalCreated: 'performance.goal.created',
  GoalUpdated: 'performance.goal.updated',
  GoalDeleted: 'performance.goal.deleted',
  /// A colleague endorsed someone's skill. `skill_endorsements` had no writer
  /// until 2026-08-07, so the portal's endorsement count was always zero.
  SkillEndorsed: 'talentory.skill.endorsed',
  ReviewCycleCreated: 'performance.review_cycle.created',
  /// Forms generated for a cycle — the step between "a cycle exists" and
  /// "people have reviews", which had no implementation until 2026-08-07.
  ReviewCycleLaunched: 'performance.review_cycle.launched',
  ReviewSubmitted: 'performance.review.submitted',
  ReviewCalibrated: 'performance.review.calibrated',
  // recruitment-service (doc 29)
  RequisitionCreated: 'recruitment.requisition.created',
  RequisitionApproved: 'recruitment.requisition.approved',
  CandidateCreated: 'recruitment.candidate.created',
  CandidateUpdated: 'recruitment.candidate.updated',
  InterviewScheduled: 'recruitment.interview.scheduled',
  OfferExtended: 'recruitment.offer.extended',
  OfferAccepted: 'recruitment.offer.accepted',
  OfferRevoked: 'recruitment.offer.revoked',
  // workplace-service (doc 29)
  AssetAssigned: 'workplace.asset.assigned',
  AssetReturned: 'workplace.asset.returned',
  AnnouncementPublished: 'workplace.announcement.published',
  PolicyPublished: 'workplace.policy.published',
  ExpenseSubmitted: 'workplace.expense.submitted',
  ExpenseApproved: 'workplace.expense.approved',
  ExpenseRejected: 'workplace.expense.rejected',
  // workflow-service (doc 24) and reporting-service (doc 25). Both services
  // shipped publishing these as raw string literals rather than catalog
  // entries, so they were absent from here entirely — which meant nothing
  // typed them, and `check:event-audit` (which scans for `publish(EventName.X`)
  // could not see them either, so six real domain events sat outside both the
  // contract catalog and the audit-coverage gate.
  WorkflowDefinitionCreated: 'workflow.definition.created',
  WorkflowDefinitionUpdated: 'workflow.definition.updated',
  WorkflowVersionPublished: 'workflow.version.published',
  WorkflowInstanceCancelled: 'workflow.instance.cancelled',
  WorkflowInstanceCompleted: 'workflow.instance.completed',
  WorkflowApprovalRequested: 'workflow.approval.requested',
  WorkflowApprovalDecided: 'workflow.approval.decided',
  ReportCreated: 'reporting.report.created',
  // payroll-service. Compensation events deliberately carry ids only — the
  // audit record retains the whole payload, and a salary figure in an audit
  // log is readable by anyone who can read the log rather than only by holders
  // of `payroll.compensation.read`.
  PayComponentCreated: 'payroll.component.created',
  PayComponentUpdated: 'payroll.component.updated',
  PayComponentDeleted: 'payroll.component.deleted',
  CompensationRecorded: 'payroll.compensation.recorded',
  CompensationUpdated: 'payroll.compensation.updated',
  CompensationDeleted: 'payroll.compensation.deleted',
  PayrollRunCreated: 'payroll.run.created',
  PayrollRunUpdated: 'payroll.run.updated',
  PayrollRunCalculated: 'payroll.run.calculated',
  PayrollRunApproved: 'payroll.run.approved',
  PayrollRunPaid: 'payroll.run.paid',
  PayrollRunCancelled: 'payroll.run.cancelled',
} as const;

export type EventName = (typeof EventName)[keyof typeof EventName];
