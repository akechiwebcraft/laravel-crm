import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface TimesheetCreatedPayload {
  timesheetId: string;
  tenantId: string;
  userId: string;
  periodStart: string;
}

export interface TimesheetUpdatedPayload {
  timesheetId: string;
  tenantId: string;
  changedFields: string[];
}

export interface TimesheetSubmittedPayload {
  timesheetId: string;
  tenantId: string;
  totalHours: number;
}

export interface TimesheetApprovedPayload {
  timesheetId: string;
  tenantId: string;
  decidedBy?: string;
  note?: string;
}

export interface TimesheetRejectedPayload {
  timesheetId: string;
  tenantId: string;
  decidedBy?: string;
  note?: string;
}

export interface TimesheetDeletedPayload {
  timesheetId: string;
  tenantId: string;
}

export interface TimeEntryLoggedPayload {
  timesheetId: string;
  tenantId: string;
  entryId: string;
  date: string;
  hours: number;
}

export interface TimesheetCommentAddedPayload {
  timesheetId: string;
  tenantId: string;
  commentId: string;
  authorId?: string;
}

export interface BackdatedRequestCreatedPayload {
  requestId: string;
  tenantId: string;
  userId: string;
  date: string;
  hours: number;
}

export interface BackdatedRequestDecidedPayload {
  requestId: string;
  tenantId: string;
  /** APPROVED | REJECTED */
  status: string;
  decidedBy?: string;
}

export type TimesheetCreatedEvent = IntegrationEvent<typeof EventName.TimesheetCreated, TimesheetCreatedPayload>;
export type TimesheetUpdatedEvent = IntegrationEvent<typeof EventName.TimesheetUpdated, TimesheetUpdatedPayload>;
export type TimesheetSubmittedEvent = IntegrationEvent<
  typeof EventName.TimesheetSubmitted,
  TimesheetSubmittedPayload
>;
export type TimesheetApprovedEvent = IntegrationEvent<
  typeof EventName.TimesheetApproved,
  TimesheetApprovedPayload
>;
export type TimesheetRejectedEvent = IntegrationEvent<
  typeof EventName.TimesheetRejected,
  TimesheetRejectedPayload
>;
export type TimesheetDeletedEvent = IntegrationEvent<typeof EventName.TimesheetDeleted, TimesheetDeletedPayload>;
export type TimeEntryLoggedEvent = IntegrationEvent<typeof EventName.TimeEntryLogged, TimeEntryLoggedPayload>;
export type TimesheetCommentAddedEvent = IntegrationEvent<
  typeof EventName.TimesheetCommentAdded,
  TimesheetCommentAddedPayload
>;
export type BackdatedRequestCreatedEvent = IntegrationEvent<
  typeof EventName.BackdatedRequestCreated,
  BackdatedRequestCreatedPayload
>;
export type BackdatedRequestDecidedEvent = IntegrationEvent<
  typeof EventName.BackdatedRequestDecided,
  BackdatedRequestDecidedPayload
>;
