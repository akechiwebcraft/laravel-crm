/**
 * In-process event bus — replaces the old HTTP fan-out (`event-transport.ts`)
 * that POSTed integration events to notification-service/audit-service's
 * ingest endpoints. Now that every domain runs in one process, "publishing"
 * an event is just invoking the handlers registered for that name directly —
 * no network hop, no serialization, no delivery queue.
 *
 * Fire-and-forget, deliberately: a subscriber's failure must never affect the
 * publisher (e.g. a login must still succeed even if a notification
 * subscriber throws). `publish()` schedules each handler and logs (never
 * throws on) a rejection; it never awaits a handler and never blocks the
 * caller.
 *
 * No subscribers are registered yet — notification-service and
 * workflow-service (the natural consumers of identity events like
 * UserLoggedIn/UserLoggedOut) have not been ported into
 * `apps/web/src/server/**` yet. The bus existing and being called from
 * login/logout is this gap's deliverable; real subscriber registration is
 * follow-up work once those domains land.
 */
import type { EventName } from '@rocketcrm/contracts';

export interface EventMeta {
  tenantId?: string;
  correlationId?: string;
}

export type EventHandler<TPayload = unknown> = (
  payload: TPayload,
  meta: EventMeta,
) => Promise<void> | void;

const subscribers = new Map<EventName, Set<EventHandler<any>>>();

function logSubscriberError(eventName: EventName, error: unknown): void {
  // eslint-disable-next-line no-console
  console.error(`[event-bus] subscriber for "${eventName}" failed`, error);
}

/**
 * Register `handler` to run whenever `eventName` is published. Multiple
 * handlers may be registered for the same event name; all run independently.
 */
export function subscribe<TPayload = unknown>(
  eventName: EventName,
  handler: EventHandler<TPayload>,
): void {
  let set = subscribers.get(eventName);
  if (!set) {
    set = new Set();
    subscribers.set(eventName, set);
  }
  set.add(handler as EventHandler<any>);
}

/**
 * Publish `eventName` with `payload` to every registered subscriber.
 * Fire-and-forget: each handler is invoked via
 * `void handler(payload, meta).catch(logError)` so a slow or throwing
 * subscriber can never delay or fail the publisher's own request. Returns
 * immediately; does not (and cannot) report subscriber outcomes back to the
 * caller.
 */
export function publish<TPayload = unknown>(
  eventName: EventName,
  payload: TPayload,
  meta: EventMeta = {},
): void {
  const set = subscribers.get(eventName);
  if (!set || set.size === 0) return;
  for (const handler of set) {
    void Promise.resolve()
      .then(() => handler(payload, meta))
      .catch((error) => logSubscriberError(eventName, error));
  }
}
