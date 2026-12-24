import type { IntegrationEvent } from './base-event';
import type { EventName } from './event-names';

export interface HelpTicketCreatedPayload {
  ticketId: string;
  tenantId: string;
  subject: string;
  priority?: string;
}

export interface HelpTicketUpdatedPayload {
  ticketId: string;
  tenantId: string;
  changedFields: string[];
}

export interface HelpTicketResolvedPayload {
  ticketId: string;
  tenantId: string;
}

export interface HelpTicketCommentAddedPayload {
  ticketId: string;
  tenantId: string;
  commentId: string;
}

export type HelpTicketCreatedEvent = IntegrationEvent<typeof EventName.HelpTicketCreated, HelpTicketCreatedPayload>;
export type HelpTicketUpdatedEvent = IntegrationEvent<typeof EventName.HelpTicketUpdated, HelpTicketUpdatedPayload>;
export type HelpTicketResolvedEvent = IntegrationEvent<typeof EventName.HelpTicketResolved, HelpTicketResolvedPayload>;
export type HelpTicketCommentAddedEvent = IntegrationEvent<
  typeof EventName.HelpTicketCommentAdded,
  HelpTicketCommentAddedPayload
>;
