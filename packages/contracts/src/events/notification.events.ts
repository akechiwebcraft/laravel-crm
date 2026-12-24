import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';
import type { NotificationChannel } from '../enums';

export interface NotificationRequestedPayload {
  tenantId: string;
  /** Target user id (for IN_APP) and/or explicit recipient address. */
  userId?: string;
  to?: string;
  channel: NotificationChannel;
  /** Template key resolved by the notification-service. */
  template: string;
  /** Variables substituted into the template. */
  variables: Record<string, string | number | boolean>;
}

export type NotificationRequestedEvent = IntegrationEvent<
  typeof EventName.NotificationRequested,
  NotificationRequestedPayload
>;
