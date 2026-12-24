import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface UserCreatedPayload {
  userId: string;
  tenantId: string;
  email: string;
  displayName: string;
}

export interface UserUpdatedPayload {
  userId: string;
  tenantId: string;
  changedFields: string[];
}

export interface PasswordChangedPayload {
  userId: string;
  tenantId: string;
  /** True when changed via reset flow (vs. authenticated change). */
  viaReset: boolean;
}

export interface EmailVerifiedPayload {
  userId: string;
  tenantId: string;
  email: string;
}

export interface UserLoggedInPayload {
  userId: string;
  tenantId: string;
  sessionId: string;
  ip?: string;
  userAgent?: string;
}

export type UserCreatedEvent = IntegrationEvent<typeof EventName.UserCreated, UserCreatedPayload>;
export type UserUpdatedEvent = IntegrationEvent<typeof EventName.UserUpdated, UserUpdatedPayload>;
export type PasswordChangedEvent = IntegrationEvent<
  typeof EventName.PasswordChanged,
  PasswordChangedPayload
>;
export type EmailVerifiedEvent = IntegrationEvent<
  typeof EventName.EmailVerified,
  EmailVerifiedPayload
>;
export type UserLoggedInEvent = IntegrationEvent<
  typeof EventName.UserLoggedIn,
  UserLoggedInPayload
>;

export interface MfaChangedPayload {
  userId: string;
  tenantId: string;
  method: string;
}

export interface SessionRevokedPayload {
  userId: string;
  tenantId: string;
  /** Ids of the sessions revoked (one for a single revoke, many for "others"). */
  sessionIds: string[];
  /** Who initiated the revocation (the user themself, or an admin). */
  revokedBy: string;
}

/** Tenant security-policy change (doc 08); `policy` is the new effective value. */
export interface PolicyUpdatedPayload {
  tenantId: string;
  updatedBy: string;
  policy: Record<string, unknown>;
}

export type MfaEnrolledEvent = IntegrationEvent<typeof EventName.MfaEnrolled, MfaChangedPayload>;
export type MfaDisabledEvent = IntegrationEvent<typeof EventName.MfaDisabled, MfaChangedPayload>;
export type SessionRevokedEvent = IntegrationEvent<
  typeof EventName.SessionRevoked,
  SessionRevokedPayload
>;
export type PasswordPolicyUpdatedEvent = IntegrationEvent<
  typeof EventName.PasswordPolicyUpdated,
  PolicyUpdatedPayload
>;
export type SessionPolicyUpdatedEvent = IntegrationEvent<
  typeof EventName.SessionPolicyUpdated,
  PolicyUpdatedPayload
>;

export interface InvitationCreatedPayload {
  invitationId: string;
  tenantId: string;
  email: string;
  roleIds: string[];
  invitedBy?: string;
}

export interface InvitationRevokedPayload {
  invitationId: string;
  tenantId: string;
  email: string;
}

export interface InvitationAcceptedPayload {
  invitationId: string;
  tenantId: string;
  userId: string;
  email: string;
  roleIds: string[];
}

export type InvitationCreatedEvent = IntegrationEvent<
  typeof EventName.InvitationCreated,
  InvitationCreatedPayload
>;
export type InvitationResentEvent = IntegrationEvent<
  typeof EventName.InvitationResent,
  InvitationCreatedPayload
>;
export type InvitationRevokedEvent = IntegrationEvent<
  typeof EventName.InvitationRevoked,
  InvitationRevokedPayload
>;
export type InvitationAcceptedEvent = IntegrationEvent<
  typeof EventName.InvitationAccepted,
  InvitationAcceptedPayload
>;
