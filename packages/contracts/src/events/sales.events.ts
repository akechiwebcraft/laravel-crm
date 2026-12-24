import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface DealCreatedPayload {
  dealId: string;
  tenantId: string;
  name: string;
  stage: string;
  amount?: number;
}

export interface DealUpdatedPayload {
  dealId: string;
  tenantId: string;
  changedFields: string[];
}

export interface DealStageChangedPayload {
  dealId: string;
  tenantId: string;
  fromStage: string;
  toStage: string;
}

export interface DealWonPayload {
  dealId: string;
  tenantId: string;
  amount?: number;
}

export interface DealLostPayload {
  dealId: string;
  tenantId: string;
}

export interface DealDeletedPayload {
  dealId: string;
  tenantId: string;
}

export interface DealMemberAssignedPayload {
  dealId: string;
  tenantId: string;
  userId: string;
  role: string;
}

export interface DealMemberRemovedPayload {
  dealId: string;
  tenantId: string;
  userId: string;
}

export interface DealGovernanceApprovedPayload {
  dealId: string;
  tenantId: string;
  approvalId: string;
  stage: string;
  workflowStatus: string;
}

export interface DealGovernanceRejectedPayload {
  dealId: string;
  tenantId: string;
  approvalId: string;
  stage: string;
  workflowStatus: string;
}

export type DealCreatedEvent = IntegrationEvent<typeof EventName.DealCreated, DealCreatedPayload>;
export type DealUpdatedEvent = IntegrationEvent<typeof EventName.DealUpdated, DealUpdatedPayload>;
export type DealStageChangedEvent = IntegrationEvent<typeof EventName.DealStageChanged, DealStageChangedPayload>;
export type DealWonEvent = IntegrationEvent<typeof EventName.DealWon, DealWonPayload>;
export type DealLostEvent = IntegrationEvent<typeof EventName.DealLost, DealLostPayload>;
export type DealDeletedEvent = IntegrationEvent<typeof EventName.DealDeleted, DealDeletedPayload>;
export type DealMemberAssignedEvent = IntegrationEvent<
  typeof EventName.DealMemberAssigned,
  DealMemberAssignedPayload
>;
export type DealMemberRemovedEvent = IntegrationEvent<
  typeof EventName.DealMemberRemoved,
  DealMemberRemovedPayload
>;
export type DealGovernanceApprovedEvent = IntegrationEvent<
  typeof EventName.DealGovernanceApproved,
  DealGovernanceApprovedPayload
>;
export type DealGovernanceRejectedEvent = IntegrationEvent<
  typeof EventName.DealGovernanceRejected,
  DealGovernanceRejectedPayload
>;
