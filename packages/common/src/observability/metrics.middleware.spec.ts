import { EventEmitter } from 'node:events';
import { MetricsMiddleware } from './metrics.middleware';
import { MetricsService } from './metrics.service';

function buildRes() {
  const res = new EventEmitter() as EventEmitter & { statusCode: number };
  res.statusCode = 200;
  return res;
}

describe('MetricsMiddleware', () => {
  it('records a request on the finish event, using the matched route pattern (not raw path)', async () => {
    const metrics = new MetricsService('project-service');
    const middleware = new MetricsMiddleware(metrics);
    const next = jest.fn();
    const req = {
      method: 'GET',
      path: '/api/v1/projects/11111111-1111-1111-1111-111111111111',
      baseUrl: '/api/v1/projects',
      route: { path: '/:id' },
    };
    const res = buildRes();
    res.statusCode = 200;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(req as any, res as any, next);
    expect(next).toHaveBeenCalled();
    res.emit('finish');

    const body = await metrics.metrics();
    expect(body).toContain('route="/api/v1/projects/:id"');
    expect(body).not.toContain('111111111111');
  });

  it('falls back to the raw path when no route matched (e.g. a 404)', async () => {
    const metrics = new MetricsService('project-service');
    const middleware = new MetricsMiddleware(metrics);
    const req = { method: 'GET', path: '/does-not-exist', baseUrl: '', route: undefined };
    const res = buildRes();
    res.statusCode = 404;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middleware.use(req as any, res as any, jest.fn());
    res.emit('finish');

    const body = await metrics.metrics();
    expect(body).toContain('route="/does-not-exist"');
    expect(body).toContain('status_code="404"');
  });
});
