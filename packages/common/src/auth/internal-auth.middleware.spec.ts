import { InternalAuthMiddleware } from './internal-auth.middleware';

/**
 * Models how Express actually presents a request to this middleware.
 *
 * Nest's `forRoutes('*')` registers the middleware per matched route, i.e.
 * `app.use('/api/v1/health/liveness', mw)`. Express then strips the mount path,
 * so inside `use()` `req.path` is `'/'` and only `req.originalUrl` carries the
 * URL the caller actually requested.
 *
 * The previous fixture set `path` to the FULL url, which no real request ever
 * has. That made the observability-exemption test pass while the exemption was
 * dead in production — every health probe and metrics scrape got a 401.
 */
function buildReq(originalUrl: string, headers: Record<string, string> = {}) {
  return {
    originalUrl,
    url: originalUrl,
    path: '/',
    header: (name: string) => headers[name.toLowerCase()],
  };
}

function buildRes() {
  const json = jest.fn();
  return { status: jest.fn().mockReturnValue({ json }), json };
}

describe('InternalAuthMiddleware', () => {
  const ORIGINAL_ENV = process.env.INTERNAL_AUTH_SECRET;
  let middleware: InternalAuthMiddleware;

  beforeEach(() => {
    middleware = new InternalAuthMiddleware();
  });

  afterEach(() => {
    if (ORIGINAL_ENV === undefined) {
      delete process.env.INTERNAL_AUTH_SECRET;
    } else {
      process.env.INTERNAL_AUTH_SECRET = ORIGINAL_ENV;
    }
  });

  it('passes through when no secret is configured (dev default)', () => {
    delete process.env.INTERNAL_AUTH_SECRET;
    const next = jest.fn();
    const res = buildRes();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(buildReq('/api/v1/users') as any, res as any, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('rejects a request missing the header when a secret is configured', () => {
    process.env.INTERNAL_AUTH_SECRET = 'a-strong-shared-secret-value-1234';
    const next = jest.fn();
    const res = buildRes();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(buildReq('/api/v1/users') as any, res as any, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        errors: [expect.objectContaining({ code: 'INTERNAL_AUTH_REQUIRED' })],
      }),
    );
  });

  it('rejects a request with the wrong secret', () => {
    process.env.INTERNAL_AUTH_SECRET = 'a-strong-shared-secret-value-1234';
    const next = jest.fn();
    const res = buildRes();
    const req = buildReq('/api/v1/users', { 'x-internal-auth': 'wrong-secret' });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(req as any, res as any, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('rejects a request with a secret of different length (timing-safe compare path)', () => {
    process.env.INTERNAL_AUTH_SECRET = 'a-strong-shared-secret-value-1234';
    const next = jest.fn();
    const res = buildRes();
    const req = buildReq('/api/v1/users', { 'x-internal-auth': 'short' });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(req as any, res as any, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('allows a request with the correct secret', () => {
    process.env.INTERNAL_AUTH_SECRET = 'a-strong-shared-secret-value-1234';
    const next = jest.fn();
    const res = buildRes();
    const req = buildReq('/api/v1/users', {
      'x-internal-auth': 'a-strong-shared-secret-value-1234',
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(req as any, res as any, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it.each([
    '/api/v1/health',
    '/api/v1/health/liveness',
    '/api/v1/health/readiness',
    '/metrics',
    '/api/v1/metrics',
  ])('exempts %s even without the header', (path) => {
    process.env.INTERNAL_AUTH_SECRET = 'a-strong-shared-secret-value-1234';
    const next = jest.fn();
    const res = buildRes();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(buildReq(path) as any, res as any, next);
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('still exempts probes when a query string is present', () => {
    process.env.INTERNAL_AUTH_SECRET = 'a-strong-shared-secret-value-1234';
    const next = jest.fn();
    const res = buildRes();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(buildReq('/api/v1/health/liveness?verbose=1') as any, res as any, next);
    expect(next).toHaveBeenCalled();
  });

  it('does not let a query string smuggle an exemption', () => {
    process.env.INTERNAL_AUTH_SECRET = 'a-strong-shared-secret-value-1234';
    const next = jest.fn();
    const res = buildRes();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(buildReq('/api/v1/users?redirect=/health/') as any, res as any, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('falls back to url/path when originalUrl is absent (non-Express adapters)', () => {
    process.env.INTERNAL_AUTH_SECRET = 'a-strong-shared-secret-value-1234';
    const next = jest.fn();
    const res = buildRes();
    const req = { url: '/api/v1/health/liveness', header: () => undefined };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(req as any, res as any, next);
    expect(next).toHaveBeenCalled();
  });
});
