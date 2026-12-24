import { Writable } from 'node:stream';
import { StructuredLogger } from './logger.service';
import { RequestContext } from '../context/request-context';

/** Captures every line pino writes, parsed as JSON, for assertions. */
function buildSink() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _enc, callback) {
      for (const raw of chunk.toString().split('\n')) {
        if (raw.trim()) lines.push(JSON.parse(raw));
      }
      callback();
    },
  });
  return { stream, lines };
}

describe('StructuredLogger', () => {
  const ORIGINAL_LOG_LEVEL = process.env.LOG_LEVEL;

  afterEach(() => {
    if (ORIGINAL_LOG_LEVEL === undefined) {
      delete process.env.LOG_LEVEL;
    } else {
      process.env.LOG_LEVEL = ORIGINAL_LOG_LEVEL;
    }
  });

  it('emits one JSON object per line with service, level, message, and time', () => {
    const { stream, lines } = buildSink();
    const logger = new StructuredLogger('project-service', stream);
    logger.log('hello world', 'Bootstrap');

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      service: 'project-service',
      level: 'info',
      msg: 'hello world',
      context: 'Bootstrap',
    });
    expect(typeof lines[0].time).toBe('string');
  });

  it('enriches log entries with the active correlation id, tenant, user, method, and route', () => {
    const { stream, lines } = buildSink();
    const logger = new StructuredLogger('project-service', stream);

    RequestContext.run(
      {
        correlationId: 'corr-123',
        tenantId: 'tenant-1',
        userId: 'user-1',
        method: 'GET',
        route: '/api/v1/projects/42',
      },
      () => logger.log('fetched project'),
    );

    expect(lines[0]).toMatchObject({
      correlationId: 'corr-123',
      tenantId: 'tenant-1',
      userId: 'user-1',
      method: 'GET',
      route: '/api/v1/projects/42',
    });
  });

  it('has no correlation fields outside a request context', () => {
    const { stream, lines } = buildSink();
    const logger = new StructuredLogger('project-service', stream);
    logger.log('boot message');
    expect(lines[0].correlationId).toBeUndefined();
    expect(lines[0].tenantId).toBeUndefined();
  });

  it('redacts known-sensitive keys in logged objects, case-insensitively', () => {
    const { stream, lines } = buildSink();
    const logger = new StructuredLogger('identity-service', stream);
    logger.log({
      message: 'login attempt',
      Authorization: 'Bearer secret-token',
      password: 'hunter2',
      nested: { refreshToken: 'abc.def.ghi', ok: true },
    });

    const msg = JSON.parse(lines[0].msg as string);
    expect(msg.Authorization).toBe('[REDACTED]');
    expect(msg.password).toBe('[REDACTED]');
    expect(msg.nested.refreshToken).toBe('[REDACTED]');
    expect(msg.nested.ok).toBe(true);
  });

  it('carries the stack trace argument through on error() without altering the message', () => {
    const { stream, lines } = buildSink();
    const logger = new StructuredLogger('identity-service', stream);
    RequestContext.run({ correlationId: 'corr-err' }, () =>
      logger.error('boom', 'Error: boom\n  at x()'),
    );
    expect(lines[0].level).toBe('error');
    expect(lines[0].msg).toBe('boom');
    expect(lines[0].stack).toBe('Error: boom\n  at x()');
  });

  it.each([
    ['debug', 'debug', false],
    ['debug', 'log', false],
    ['warn', 'log', true],
    ['log', 'warn', false],
  ] as const)('LOG_LEVEL=%s suppresses a %s-level call: %s', (configured, called, suppressed) => {
    process.env.LOG_LEVEL = configured;
    const { stream, lines } = buildSink();
    const logger = new StructuredLogger('svc', stream);
    (logger[called as 'debug' | 'log' | 'warn'] as (m: unknown) => void)('msg');
    expect(lines.length === 0).toBe(suppressed);
  });
});
