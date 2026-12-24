import { Logger } from '@nestjs/common';
import type { IntegrationEvent } from '@rocketcrm/contracts';
import {
  deliverIntegrationEvent,
  deliversToNotifications,
  deliversToWorkflows,
  resolveEventTransportOptions,
} from './event-transport';

const notificationEvent = {
  id: 'evt-2',
  name: 'notification.notification.requested',
  version: 1,
  occurredAt: '2026-08-06T00:00:00.000Z',
  source: 'identity-service',
  tenantId: 'tenant-1',
  payload: {
    tenantId: 'tenant-1',
    userId: 'user-1',
    to: 'ada@example.com',
    channel: 'EMAIL',
    template: 'password-reset',
    variables: { link: 'https://example.test/reset' },
  },
} as unknown as IntegrationEvent;

const event = {
  id: 'evt-1',
  name: 'project.created',
  version: 1,
  occurredAt: '2026-08-06T00:00:00.000Z',
  source: 'project-service',
  tenantId: 'tenant-1',
  correlationId: 'corr-1',
  payload: { projectId: 'p1' },
} as unknown as IntegrationEvent;

describe('deliverIntegrationEvent', () => {
  let logger: Logger;
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    logger = new Logger('test');
    warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    log = jest.spyOn(logger, 'log').mockImplementation(() => undefined);
    fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 202 } as Response);
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => jest.restoreAllMocks());

  it('POSTs the event to audit-service /api/v1/audit/events', async () => {
    await deliverIntegrationEvent(event, logger, { auditServiceUrl: 'http://audit:3004' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://audit:3004/api/v1/audit/events');
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((init as RequestInit).body))).toMatchObject({
      name: 'project.created',
      tenantId: 'tenant-1',
      correlationId: 'corr-1',
    });
  });

  it('tolerates a trailing slash on the base url', async () => {
    await deliverIntegrationEvent(event, logger, { auditServiceUrl: 'http://audit:3004/' });
    expect(fetchMock.mock.calls[0][0]).toBe('http://audit:3004/api/v1/audit/events');
  });

  it('stamps the internal-auth header when a secret is configured', async () => {
    await deliverIntegrationEvent(event, logger, {
      auditServiceUrl: 'http://audit:3004',
      internalAuthSecret: 's3cret',
    });
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers['x-internal-auth']).toBe('s3cret');
  });

  it('omits the header entirely when no secret is configured', async () => {
    // Sending an empty header is not equivalent: InternalAuthMiddleware compares
    // it against the configured secret and would reject it.
    await deliverIntegrationEvent(event, logger, { auditServiceUrl: 'http://audit:3004' });
    const headers = (fetchMock.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers).not.toHaveProperty('x-internal-auth');
  });

  it('bounds the request so a hung audit-service cannot accumulate sockets', async () => {
    await deliverIntegrationEvent(event, logger, { auditServiceUrl: 'http://audit:3004' });
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  // The behaviour this replaced: no audit-service configured meant the event
  // went to a log line. That path is kept for single-service local runs, and
  // must keep working or those runs regress to silence.
  it('falls back to the structured log when no audit url is configured', async () => {
    await deliverIntegrationEvent(event, logger, {});
    expect(fetchMock).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(expect.stringContaining('event.published'));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('project.created'));
  });

  describe('never disturbs the caller', () => {
    // A mutation that already committed must not fail, stall or roll back
    // because the audit trail is unreachable. Every one of these would
    // otherwise surface as an unhandled rejection at the `void` call site —
    // the exact failure mode that crash-looped reporting-service (P1-8).
    it('resolves when the transport rejects', async () => {
      fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
      await expect(
        deliverIntegrationEvent(event, logger, { auditServiceUrl: 'http://audit:3004' }),
      ).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('event.publish_failed'));
    });

    it('resolves and warns when audit-service answers non-2xx', async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 401 } as Response);
      await expect(
        deliverIntegrationEvent(event, logger, { auditServiceUrl: 'http://audit:3004' }),
      ).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('HTTP 401'));
    });

    it('resolves when the request times out', async () => {
      fetchMock.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'TimeoutError' }));
      await expect(
        deliverIntegrationEvent(event, logger, { auditServiceUrl: 'http://audit:3004', timeoutMs: 1 }),
      ).resolves.toBeUndefined();
    });
  });
});

describe('deliversToNotifications', () => {
  // The routing rule mirrors notification-service's own acceptance test rather
  // than naming events, so it cannot drift when that service learns a new one.
  it('accepts a NotificationRequested payload (channel + template)', () => {
    expect(deliversToNotifications(notificationEvent)).toBe(true);
  });

  it('accepts a mention regardless of payload shape', () => {
    expect(
      deliversToNotifications({ name: 'notification.mention.created', payload: {} } as unknown as IntegrationEvent),
    ).toBe(true);
  });

  it('rejects an ordinary domain event', () => {
    expect(deliversToNotifications(event)).toBe(false);
  });

  it('rejects a half-formed request that notification-service would refuse anyway', () => {
    // ingestEvent returns { recorded: false } without both fields — forwarding
    // it would only manufacture a misleading failure in the logs.
    expect(
      deliversToNotifications({ name: 'x', payload: { channel: 'EMAIL' } } as unknown as IntegrationEvent),
    ).toBe(false);
    expect(
      deliversToNotifications({ name: 'x', payload: { template: 't' } } as unknown as IntegrationEvent),
    ).toBe(false);
  });
});

describe('fan-out to notification-service', () => {
  let logger: Logger;
  let warn: jest.SpyInstance;
  let fetchMock: jest.Mock;
  const both = {
    auditServiceUrl: 'http://audit:3004',
    notificationServiceUrl: 'http://notify:3005',
  };

  beforeEach(() => {
    logger = new Logger('test');
    warn = jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    jest.spyOn(logger, 'log').mockImplementation(() => undefined);
    fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 202 } as Response);
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => jest.restoreAllMocks());

  const urls = () => fetchMock.mock.calls.map((c) => String(c[0]));

  it('sends a notification request to both audit and notification services', async () => {
    await deliverIntegrationEvent(notificationEvent, logger, both);
    expect(urls()).toEqual(
      expect.arrayContaining(['http://audit:3004/api/v1/audit/events', 'http://notify:3005/api/v1/notifications/events']),
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('sends an ordinary domain event to audit only', async () => {
    await deliverIntegrationEvent(event, logger, both);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(urls()[0]).toBe('http://audit:3004/api/v1/audit/events');
  });

  it('still records the audit event when notification-service is down', async () => {
    // Independent subscribers: one failing must not take out the other.
    fetchMock.mockImplementation((url: string) =>
      String(url).includes('notify')
        ? Promise.reject(new Error('ECONNREFUSED'))
        : Promise.resolve({ ok: true, status: 202 } as Response),
    );
    await expect(deliverIntegrationEvent(notificationEvent, logger, both)).resolves.toBeUndefined();
    expect(urls()).toContain('http://audit:3004/api/v1/audit/events');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('event.publish_failed'));
  });

  it('warns loudly when a notification request has nowhere to go', async () => {
    // The exact condition that hid the original defect: the caller believes it
    // sent an email, and nothing anywhere says otherwise.
    await deliverIntegrationEvent(notificationEvent, logger, { auditServiceUrl: 'http://audit:3004' });
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('event.notification_undeliverable'),
    );
  });

  it('does not warn for ordinary events when notification-service is unset', async () => {
    await deliverIntegrationEvent(event, logger, { auditServiceUrl: 'http://audit:3004' });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('fan-out to workflow-service', () => {
  let logger: Logger;
  let fetchMock: jest.Mock;
  const all = {
    auditServiceUrl: 'http://audit:3004',
    notificationServiceUrl: 'http://notify:3005',
    workflowServiceUrl: 'http://workflow:3024',
  };

  beforeEach(() => {
    logger = new Logger('test');
    jest.spyOn(logger, 'warn').mockImplementation(() => undefined);
    jest.spyOn(logger, 'log').mockImplementation(() => undefined);
    fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 202 } as Response);
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => jest.restoreAllMocks());

  const urls = () => fetchMock.mock.calls.map((c) => String(c[0]));

  it('delivers a tenant-scoped domain event to workflow-service as well as audit', async () => {
    await deliverIntegrationEvent(event, logger, all);
    expect(urls()).toEqual(
      expect.arrayContaining([
        'http://audit:3004/api/v1/audit/events',
        'http://workflow:3024/api/v1/workflows/events',
      ]),
    );
  });

  it('skips workflow-service for a platform-level event with no tenant', async () => {
    // A workflow definition is tenant-scoped; nothing could match.
    const platformEvent = { ...event, tenantId: undefined };
    await deliverIntegrationEvent(platformEvent, logger, all);
    expect(urls()).not.toContain('http://workflow:3024/api/v1/workflows/events');
  });

  it('does not feed workflow-service its own events back to itself', async () => {
    // No hop count survives the envelope, so a workflow triggering on
    // `workflow.*` would start a fresh instance under a new entity id on every
    // completion — unbounded, and past both the maxHops and same-entity guards.
    const ownEvent = { ...event, source: 'workflow-service', name: 'workflow.instance.completed' };
    await deliverIntegrationEvent(ownEvent, logger, all);
    expect(urls()).not.toContain('http://workflow:3024/api/v1/workflows/events');
    expect(urls()).toContain('http://audit:3004/api/v1/audit/events');
  });

  it('is unaffected by workflow-service being down', async () => {
    fetchMock.mockImplementation((url: string) =>
      String(url).includes('workflow')
        ? Promise.reject(new Error('ECONNREFUSED'))
        : Promise.resolve({ ok: true, status: 202 } as Response),
    );
    await expect(deliverIntegrationEvent(event, logger, all)).resolves.toBeUndefined();
    expect(urls()).toContain('http://audit:3004/api/v1/audit/events');
  });

  it('reports a decision for every event when asked directly', () => {
    expect(deliversToWorkflows(event)).toBe(true);
    expect(deliversToWorkflows({ ...event, tenantId: undefined })).toBe(false);
    expect(deliversToWorkflows({ ...event, source: 'workflow-service' })).toBe(false);
  });

  it('breaks the cycle on either signal alone', () => {
    // `source` is set from WORKFLOW_SERVICE_NAME, which a deployment can
    // override; the `workflow.` namespace is a convention, not an enforced
    // rule. Each has to be sufficient by itself.
    expect(deliversToWorkflows({ ...event, source: 'workflow', name: 'workflow.instance.completed' })).toBe(false);
    expect(deliversToWorkflows({ ...event, source: 'workflow-service', name: 'task.task.created' })).toBe(false);
  });
});

describe('resolveEventTransportOptions', () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });

  it('reads the current environment on each call, not at import time', () => {
    delete process.env.AUDIT_SERVICE_URL;
    expect(resolveEventTransportOptions().auditServiceUrl).toBeUndefined();

    process.env.AUDIT_SERVICE_URL = 'http://audit:3004';
    process.env.NOTIFICATION_SERVICE_URL = 'http://notify:3005';
    process.env.WORKFLOW_SERVICE_URL = 'http://workflow:3024';
    process.env.INTERNAL_AUTH_SECRET = 'shh';
    expect(resolveEventTransportOptions()).toEqual({
      auditServiceUrl: 'http://audit:3004',
      notificationServiceUrl: 'http://notify:3005',
      workflowServiceUrl: 'http://workflow:3024',
      internalAuthSecret: 'shh',
    });
  });
});
