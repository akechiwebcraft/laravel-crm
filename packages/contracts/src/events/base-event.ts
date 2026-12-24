/**
 * Envelope for every asynchronous integration event published on the bus
 * (Azure Service Bus in production, in-memory/Redis in dev). Services publish
 * and consume `IntegrationEvent<TName, TPayload>` — never raw payloads — so
 * routing, tracing, and versioning are uniform.
 */
export interface IntegrationEvent<TName extends string = string, TPayload = unknown> {
  /** Unique id for idempotent consumers. */
  id: string;
  /** Discriminator, e.g. "identity.user.created". */
  name: TName;
  /** Schema version of the payload. */
  version: number;
  /** ISO-8601 emission time. */
  occurredAt: string;
  /** Originating service name. */
  source: string;
  /** Tenant the event belongs to (when applicable). */
  tenantId?: string;
  /** Correlation id propagated from the originating request. */
  correlationId?: string;
  /** Typed event body. */
  payload: TPayload;
}
