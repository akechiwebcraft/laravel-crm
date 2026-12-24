import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface ProjectCreatedPayload {
  projectId: string;
  tenantId: string;
  name: string;
  code?: string;
  status: string;
  createdBy?: string;
}

export interface ProjectUpdatedPayload {
  projectId: string;
  tenantId: string;
  changedFields: string[];
}

export interface ProjectArchivedPayload {
  projectId: string;
  tenantId: string;
}

export interface ProjectDeletedPayload {
  projectId: string;
  tenantId: string;
}

export interface ProjectStatusChangedPayload {
  projectId: string;
  tenantId: string;
  fromStatus: string;
  toStatus: string;
}

export interface MemberAssignedPayload {
  projectId: string;
  tenantId: string;
  userId: string;
  role: string;
}

export interface MemberRemovedPayload {
  projectId: string;
  tenantId: string;
  userId: string;
}

export interface AttachmentUploadedPayload {
  projectId: string;
  tenantId: string;
  attachmentId: string;
  name: string;
}

export interface CommentAddedPayload {
  projectId: string;
  tenantId: string;
  commentId: string;
  authorId?: string;
}

export type ProjectCreatedEvent = IntegrationEvent<typeof EventName.ProjectCreated, ProjectCreatedPayload>;
export type ProjectUpdatedEvent = IntegrationEvent<typeof EventName.ProjectUpdated, ProjectUpdatedPayload>;
export type ProjectArchivedEvent = IntegrationEvent<typeof EventName.ProjectArchived, ProjectArchivedPayload>;
export type ProjectDeletedEvent = IntegrationEvent<typeof EventName.ProjectDeleted, ProjectDeletedPayload>;
export type ProjectStatusChangedEvent = IntegrationEvent<
  typeof EventName.ProjectStatusChanged,
  ProjectStatusChangedPayload
>;
export type MemberAssignedEvent = IntegrationEvent<typeof EventName.MemberAssigned, MemberAssignedPayload>;
export type MemberRemovedEvent = IntegrationEvent<typeof EventName.MemberRemoved, MemberRemovedPayload>;
export type AttachmentUploadedEvent = IntegrationEvent<
  typeof EventName.AttachmentUploaded,
  AttachmentUploadedPayload
>;
export type CommentAddedEvent = IntegrationEvent<typeof EventName.CommentAdded, CommentAddedPayload>;
