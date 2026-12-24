import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface WbsPlanCreatedPayload {
  planId: string;
  tenantId: string;
  name: string;
  projectId?: string;
}

export interface WbsPlanUpdatedPayload {
  planId: string;
  tenantId: string;
  changedFields: string[];
}

export interface WbsPlanSubmittedPayload {
  planId: string;
  tenantId: string;
  totalCost: number;
  totalHours: number;
}

export interface WbsPlanApprovedPayload {
  planId: string;
  tenantId: string;
  decidedBy?: string;
  note?: string;
}

export interface WbsPlanRejectedPayload {
  planId: string;
  tenantId: string;
  decidedBy?: string;
  note?: string;
}

export interface WbsPlanDeletedPayload {
  planId: string;
  tenantId: string;
}

export interface WbsTaskCreatedPayload {
  planId: string;
  tenantId: string;
  taskId: string;
  name: string;
  hours: number;
  cost: number;
}

export interface WbsTaskUpdatedPayload {
  planId: string;
  tenantId: string;
  taskId: string;
  changedFields: string[];
}

export interface WbsMilestoneCreatedPayload {
  planId: string;
  tenantId: string;
  milestoneId: string;
  name: string;
}

export interface WbsDependencyAddedPayload {
  planId: string;
  tenantId: string;
  dependencyId: string;
  fromTaskId: string;
  toTaskId: string;
}

export type WbsPlanCreatedEvent = IntegrationEvent<typeof EventName.WbsPlanCreated, WbsPlanCreatedPayload>;
export type WbsPlanUpdatedEvent = IntegrationEvent<typeof EventName.WbsPlanUpdated, WbsPlanUpdatedPayload>;
export type WbsPlanSubmittedEvent = IntegrationEvent<typeof EventName.WbsPlanSubmitted, WbsPlanSubmittedPayload>;
export type WbsPlanApprovedEvent = IntegrationEvent<typeof EventName.WbsPlanApproved, WbsPlanApprovedPayload>;
export type WbsPlanRejectedEvent = IntegrationEvent<typeof EventName.WbsPlanRejected, WbsPlanRejectedPayload>;
export type WbsPlanDeletedEvent = IntegrationEvent<typeof EventName.WbsPlanDeleted, WbsPlanDeletedPayload>;
export type WbsTaskCreatedEvent = IntegrationEvent<typeof EventName.WbsTaskCreated, WbsTaskCreatedPayload>;
export type WbsTaskUpdatedEvent = IntegrationEvent<typeof EventName.WbsTaskUpdated, WbsTaskUpdatedPayload>;
export type WbsMilestoneCreatedEvent = IntegrationEvent<
  typeof EventName.WbsMilestoneCreated,
  WbsMilestoneCreatedPayload
>;
export type WbsDependencyAddedEvent = IntegrationEvent<
  typeof EventName.WbsDependencyAdded,
  WbsDependencyAddedPayload
>;
