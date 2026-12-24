import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface LeaveTypeCreatedPayload {
  tenantId: string;
  leaveTypeId: string;
}

export interface LeaveTypeUpdatedPayload {
  tenantId: string;
  leaveTypeId: string;
}

export interface LeaveTypeDeletedPayload {
  tenantId: string;
  leaveTypeId: string;
}

export interface LeaveRequestCreatedPayload {
  tenantId: string;
  leaveRequestId: string;
  employeeId: string;
}

export interface LeaveRequestUpdatedPayload {
  tenantId: string;
  leaveRequestId: string;
}

export interface LeaveRequestApprovedPayload {
  tenantId: string;
  leaveRequestId: string;
  approverId: string;
}

export interface LeaveRequestRejectedPayload {
  tenantId: string;
  leaveRequestId: string;
}

export interface LeaveRequestCancelledPayload {
  tenantId: string;
  leaveRequestId: string;
}

export type LeaveTypeCreatedEvent = IntegrationEvent<typeof EventName.LeaveTypeCreated, LeaveTypeCreatedPayload>;
export type LeaveTypeUpdatedEvent = IntegrationEvent<typeof EventName.LeaveTypeUpdated, LeaveTypeUpdatedPayload>;
export type LeaveTypeDeletedEvent = IntegrationEvent<typeof EventName.LeaveTypeDeleted, LeaveTypeDeletedPayload>;
export type LeaveRequestCreatedEvent = IntegrationEvent<typeof EventName.LeaveRequestCreated, LeaveRequestCreatedPayload>;
export type LeaveRequestUpdatedEvent = IntegrationEvent<typeof EventName.LeaveRequestUpdated, LeaveRequestUpdatedPayload>;
export type LeaveRequestApprovedEvent = IntegrationEvent<typeof EventName.LeaveRequestApproved, LeaveRequestApprovedPayload>;
export type LeaveRequestRejectedEvent = IntegrationEvent<typeof EventName.LeaveRequestRejected, LeaveRequestRejectedPayload>;
export type LeaveRequestCancelledEvent = IntegrationEvent<typeof EventName.LeaveRequestCancelled, LeaveRequestCancelledPayload>;
