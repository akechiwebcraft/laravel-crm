import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface TaskCreatedPayload {
  taskId: string;
  tenantId: string;
  title: string;
  type: string;
  status: string;
}

export interface TaskUpdatedPayload {
  taskId: string;
  tenantId: string;
  changedFields: string[];
}

export interface TaskMovedPayload {
  taskId: string;
  tenantId: string;
  fromStatus: string;
  toStatus: string;
}

export interface TaskDeletedPayload {
  taskId: string;
  tenantId: string;
}

export interface TaskCommentAddedPayload {
  taskId: string;
  tenantId: string;
  commentId: string;
}

export type TaskCreatedEvent = IntegrationEvent<typeof EventName.TaskCreated, TaskCreatedPayload>;
export type TaskUpdatedEvent = IntegrationEvent<typeof EventName.TaskUpdated, TaskUpdatedPayload>;
export type TaskMovedEvent = IntegrationEvent<typeof EventName.TaskMoved, TaskMovedPayload>;
export type TaskDeletedEvent = IntegrationEvent<typeof EventName.TaskDeleted, TaskDeletedPayload>;
export type TaskCommentAddedEvent = IntegrationEvent<
  typeof EventName.TaskCommentAdded,
  TaskCommentAddedPayload
>;
