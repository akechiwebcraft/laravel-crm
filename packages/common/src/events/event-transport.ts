import { Logger } from '@nestjs/common';
import type { IntegrationEvent } from '@rocketcrm/contracts';
import { INTERNAL_AUTH_HEADER } from '../constants';

/**
 * Delivers a domain integration event to audit-service's ingest endpoint.
 *
 * ── Why this exists ──────────────────────────────────────────────────────
 *
 * Every one of the 30 services has its own `EventPublisher`. All 30 built a
 * correct `IntegrationEvent` envelope and then did exactly this with it:
 *
 *     // TODO: replace with Azure Service Bus publish / outbox insert.
 *     this.logger.log(`event.published ${JSON.stringify(event)}`);
 *
 * So **no domain event has ever left the process that raised it.** Not
 * `project.created`, not `task.updated`, not `lead.converted` — every mutation
 * in the platform wrote a log line and stopped there. The only thing ever
 * reaching `POST /audit/events` was `AuthzAuditEmitter` in `@rocketcrm/authz`,
 * which sends authorization allow/deny decisions, and nothing at all has ever
 * called `POST /audit/logs` outside audit-service's own e2e spec.
 *
 * The visible consequence is the record History tab (doc 20 H7): it reads
 * `GET /audit/entities/<type>/:id/history`, and audit-service holds no entity
 * records to answer with, so it has rendered empty for every entity since it
 * shipped. Doc 30 diagnosed a *related* half of this — that project and task
 * events were not mapped in audit-service's `event-mapper` at all — and added
 * the mappings, which was correct and necessary; but the mapper sits behind an
 * endpoint no service was calling, so the tab stayed empty and the fix looked
 * complete. This is the other half.
 *
 * ── What this deliberately is not ────────────────────────────────────────
 *
 * Not a message bus. The original TODO's plan — Azure Service Bus, or a
 * transactional outbox — remains the right destination for ordering,
 * durability and fan-out to more than one consumer, and callers do not change
 * when it arrives. This is the honest interim: the same fire-and-forget HTTP
 * hop that the authz decision path already uses in production, which turns
 * "events go nowhere" into "events reach the audit trail".
 *
 * Its limits, stated plainly: delivery is at-most-once, an audit-service
 * outage drops events silently (by design — see below), and ordering is not
 * guaranteed. An outbox fixes all three.
 *
 * ── Failure policy ───────────────────────────────────────────────────────
 *
 * Fire-and-forget, exactly like `AuthzAuditEmitter`. A mutation that succeeded
 * must not be failed, delayed, or rolled back because the audit trail is
 * unreachable — the business write is the transaction, the event is a
 * side-effect. Failures warn; they never throw into the caller.
 */
export interface EventTransportOptions {
  /** Base URL of audit-service. When unset, events fall back to logging. */
  auditServiceUrl?: string;
  /**
   * Base URL of notification-service. Previously known to nothing but the
   * gateway — see `deliversToNotifications` below for why that mattered.
   */
  notificationServiceUrl?: string;
  /**
   * Base URL of workflow-service. See `deliversToWorkflows` for why this is
   * the third subscriber and not a per-service client.
   */
  workflowServiceUrl?: string;
  /** Shared service-to-service secret (doc 05); omitted when unset. */
  internalAuthSecret?: string;
  /** Bounds each request so a hung subscriber cannot accumulate sockets. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5_000;

/**
 * Ingest paths of the event subscribers, declared once.
 *
 * ── Why these are constants and why they start with `/api/v1` ────────────
 *
 * They did not, and every event went to a 404.
 *
 * Every service bootstraps with `setGlobalPrefix('api')` and URI versioning at
 * `v1`, so audit-service's `@Post('events')` on `@Controller('audit')` serves
 * `/api/v1/audit/events` and nothing else — as its own e2e spec asserts. But
 * this transport (P0-23) and notification's branch of it (P0-24) both built
 * `${AUDIT_SERVICE_URL}/audit/events`, and `AUDIT_SERVICE_URL` is
 * `http://audit-service:3004` in `.env.example`, `docker-compose.full.yml`, the
 * Helm values and the base configmap — no prefix anywhere. `AuthzAuditEmitter`
 * has had the same bug since doc 02, which is why authorization decisions never
 * appeared either.
 *
 * The consequence is that both P0 fixes were inert in every real deployment:
 * events reached a 404 instead of the audit trail, and notification requests
 * reached a 404 instead of the mailer, so *still* no transactional email. What
 * kept it hidden is that the failure is logged as `event.publish_failed … HTTP
 * 404` — a warn line in a service that is expected to emit warns when a
 * subscriber is down — and that the unit specs pinned the wrong URL as the
 * expected value, so they agreed with the defect. (Every other internal client
 * in `@rocketcrm/authz` — grants, flags, limits — got this right, which is what
 * makes the three outliers findable.)
 *
 * Declaring them here means the sender and the receiving service's spec check
 * the same string: see `audit.controller.spec.ts`, `notifications.controller.spec.ts`
 * and `instances.controller.spec.ts`, each of which resolves its own controller's
 * real route from Nest metadata and asserts it equals the constant below.
 */
export const AUDIT_EVENT_INGEST_PATH = '/api/v1/audit/events';
export const NOTIFICATION_EVENT_INGEST_PATH = '/api/v1/notifications/events';
export const WORKFLOW_EVENT_INGEST_PATH = '/api/v1/workflows/events';

/**
 * Resolve transport options from the environment. Read per call rather than
 * captured at import time so a service that configures env after module load
 * (and every test that sets it per-case) sees the current value.
 */
export function resolveEventTransportOptions(): EventTransportOptions {
  return {
    auditServiceUrl: process.env.AUDIT_SERVICE_URL,
    notificationServiceUrl: process.env.NOTIFICATION_SERVICE_URL,
    workflowServiceUrl: process.env.WORKFLOW_SERVICE_URL,
    internalAuthSecret: process.env.INTERNAL_AUTH_SECRET,
  };
}

/**
 * Should this event also go to workflow-service?
 *
 * ── Why this subscriber exists ────────────────────────────────────────────
 *
 * workflow-service (doc 24) supports three trigger types, and `EVENT` is the
 * one the whole design rests on: the four legacy approval chains it was built
 * to replace are all seeded as `EVENT` workflows on
 * `timesheet.timesheet.submitted`, `sales.deal.stage_changed`,
 * `wbs.plan.submitted` and `project.request.submitted`. The engine matches
 * them, the admin designer offers them, and its `POST /workflows/trigger`
 * endpoint is documented as the place "owning services (or the future event
 * bus)" deliver to.
 *
 * **Nothing delivered to it.** Doc 24 recorded auto-triggering as deferred
 * because events were log-only, and doc 30 then hand-wired a bespoke
 * `WorkflowTriggerClient` inside task-service for three task events — the only
 * path in the platform that ever called it. So of 30 services, 29 could not
 * start a workflow, and a tenant admin could build and publish an EVENT
 * workflow on any other module that was incapable of ever firing. P0-23 fixed
 * the first mile (events now actually leave the publisher); this is the branch
 * of that pipe that was never laid.
 *
 * ── The two filters, and why neither is a list ───────────────────────────
 *
 * **Tenant.** A workflow definition is tenant-scoped, so an event with no
 * `tenantId` — platform-level billing, releases, cross-tenant admin — cannot
 * match one. Skipping it is a property of the envelope, not a curated list.
 *
 * **Origin.** Events raised by workflow-service itself are not fed back to it.
 * The envelope carries no hop count, so the engine's `maxHops` guard cannot see
 * across an event boundary: a workflow triggered on `workflow.instance.*` would
 * complete, publish, and start a *fresh* instance under a new entity id, which
 * the same-entity cooldown cannot catch either. That is an unbounded loop with
 * no backstop, so the conservative cut is to break the cycle here. The cost is
 * real and worth naming — you cannot currently chain a workflow off an approval
 * outcome — and the fix is propagating hop count through the envelope, which
 * belongs with the durable bus rather than this interim.
 *
 * Everything else is forwarded. Not a name list, deliberately: which events are
 * interesting is per-tenant database state that this package cannot see, and a
 * static allowlist here would silently stop matching the day someone adds an
 * event — the exact failure mode `deliversToNotifications` was written to
 * avoid. The cost of forwarding everything is one extra concurrent, unawaited
 * HTTP hop per mutation, resolved on the far side by a single indexed lookup on
 * `(tenantId, triggerEvent)` that returns nothing for the common case.
 */
export function deliversToWorkflows(event: IntegrationEvent): boolean {
  if (!event.tenantId) return false;
  // Two independent tests for the same cycle, because either one alone is a
  // thread to pull: `source` comes from `WORKFLOW_SERVICE_NAME`, which is
  // env-overridable and defaults to the right value only by convention, and the
  // `workflow.` namespace is owned by that service but is a naming rule rather
  // than an enforced one. Either being sufficient means neither has to be
  // trusted on its own.
  if (event.source === 'workflow-service') return false;
  return !event.name.startsWith('workflow.');
}

/**
 * Should this event also go to notification-service?
 *
 * ── Why this is a predicate and not a list of event names ─────────────────
 *
 * notification-service exposes `POST /notifications/events`, described in its
 * own OpenAPI summary as "Ingest a NotificationRequested integration event".
 * Fourteen call sites across identity, help, crm, employee and ops publish
 * `NotificationRequested` — password resets, invitations, ticket updates,
 * import and export completions — and **not one of them ever reached it**,
 * because `EventPublisher` only logged (P0-23) and `NOTIFICATION_SERVICE_URL`
 * was known to nothing but the gateway. So the platform has never sent a
 * transactional email. P0-3 replaced notification-service's log-only email
 * provider with a real SMTP one, which was correct and necessary — but it
 * repaired the last mile of a pipeline whose first mile was never connected.
 *
 * The obvious implementation is a hard-coded list of the event names
 * notification-service handles. That list would be wrong the first time
 * someone teaches it a new one, silently, in the same way
 * `authz-coverage.spec.ts` stopped covering new controllers (doc 30 finding 7).
 *
 * So this mirrors notification-service's *own* acceptance test instead: its
 * `ingestEvent` takes `MentionCreated`, and otherwise requires `channel` and
 * `template` on the payload, returning `{recorded:false}` without them. Any
 * event that would be accepted there is forwarded; anything else is not. If
 * that service widens what it accepts, this widens with it.
 */
export function deliversToNotifications(event: IntegrationEvent): boolean {
  if (event.name === 'notification.mention.created') return true;
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  return Boolean(payload.channel && payload.template);
}

/** POST one event to one subscriber. Never throws. */
async function postTo(
  baseUrl: string,
  path: string,
  event: IntegrationEvent,
  logger: Logger,
  options: EventTransportOptions,
): Promise<void> {
  const url = `${baseUrl.replace(/\/$/, '')}${path}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(options.internalAuthSecret
          ? { [INTERNAL_AUTH_HEADER]: options.internalAuthSecret }
          : {}),
      },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    if (!res.ok) {
      logger.warn(`event.publish_failed ${event.name} → ${url} HTTP ${res.status}`);
    }
  } catch (error) {
    logger.warn(`event.publish_failed ${event.name} → ${url} ${String(error)}`);
  }
}

/**
 * Fan one event out to its subscribers. Never throws. Returns the promise so
 * tests can await delivery; production callers intentionally ignore it.
 *
 * Subscribers are independent: notification-service being down must not stop
 * the audit record, and vice versa. `Promise.all` over two never-rejecting
 * calls gives that, and keeps the two requests concurrent rather than serial.
 */
export async function deliverIntegrationEvent(
  event: IntegrationEvent,
  logger: Logger,
  options: EventTransportOptions = resolveEventTransportOptions(),
): Promise<void> {
  const targets: Array<Promise<void>> = [];

  if (options.auditServiceUrl) {
    targets.push(postTo(options.auditServiceUrl, AUDIT_EVENT_INGEST_PATH, event, logger, options));
  }
  if (deliversToNotifications(event)) {
    if (options.notificationServiceUrl) {
      targets.push(
        postTo(options.notificationServiceUrl, NOTIFICATION_EVENT_INGEST_PATH, event, logger, options),
      );
    } else if (options.auditServiceUrl) {
      // Deliberately noisy. This event *is* a notification request — a password
      // reset, an invitation, a ticket update — and there is nowhere to send
      // it. Staying quiet here is how the original defect survived: the send
      // looked successful to every caller while nothing was delivered. If a
      // deployment genuinely wants notifications off, that should be a
      // decision someone can see in the logs.
      logger.warn(
        `event.notification_undeliverable ${event.name} — NOTIFICATION_SERVICE_URL is not set`,
      );
    }
  }
  if (options.workflowServiceUrl && deliversToWorkflows(event)) {
    targets.push(postTo(options.workflowServiceUrl, WORKFLOW_EVENT_INGEST_PATH, event, logger, options));
  }

  // No subscriber configured (local single-service runs, unit tests): keep the
  // original structured log so nothing regresses to silence.
  if (targets.length === 0) {
    logger.log(`event.published ${JSON.stringify(event)}`);
    return;
  }

  await Promise.all(targets);
}
