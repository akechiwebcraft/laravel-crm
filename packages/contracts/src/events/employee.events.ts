import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface EmployeeCreatedPayload {
  employeeId: string;
  tenantId: string;
  name: string;
  department?: string;
}

export interface EmployeeUpdatedPayload {
  employeeId: string;
  tenantId: string;
  changedFields: string[];
}

export interface EmployeeDeletedPayload {
  employeeId: string;
  tenantId: string;
}

export interface EmployeeStatusChangedPayload {
  employeeId: string;
  tenantId: string;
  fromStatus: string;
  toStatus: string;
}

export type EmployeeCreatedEvent = IntegrationEvent<typeof EventName.EmployeeCreated, EmployeeCreatedPayload>;
export type EmployeeUpdatedEvent = IntegrationEvent<typeof EventName.EmployeeUpdated, EmployeeUpdatedPayload>;
export type EmployeeDeletedEvent = IntegrationEvent<typeof EventName.EmployeeDeleted, EmployeeDeletedPayload>;
export type EmployeeStatusChangedEvent = IntegrationEvent<
  typeof EventName.EmployeeStatusChanged,
  EmployeeStatusChangedPayload
>;
