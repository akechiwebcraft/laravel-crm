import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface SkillClaimSubmittedPayload {
  claimId: string;
  tenantId: string;
  userId: string;
  skill: string;
}

export interface SkillClaimDecidedPayload {
  claimId: string;
  tenantId: string;
  userId: string;
  skill: string;
  reviewer?: string;
}

export interface AssessmentCompletedPayload {
  assessmentId: string;
  tenantId: string;
  userId: string;
  score?: number;
}

export type SkillClaimSubmittedEvent = IntegrationEvent<
  typeof EventName.SkillClaimSubmitted,
  SkillClaimSubmittedPayload
>;
export type SkillClaimApprovedEvent = IntegrationEvent<
  typeof EventName.SkillClaimApproved,
  SkillClaimDecidedPayload
>;
export type SkillClaimRejectedEvent = IntegrationEvent<
  typeof EventName.SkillClaimRejected,
  SkillClaimDecidedPayload
>;
export type AssessmentCompletedEvent = IntegrationEvent<
  typeof EventName.AssessmentCompleted,
  AssessmentCompletedPayload
>;
