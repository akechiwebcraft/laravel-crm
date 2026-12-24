import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  it('exposes the registry content type and default process metrics under the service label', async () => {
    const metrics = new MetricsService('project-service');
    const body = await metrics.metrics();
    expect(metrics.contentType).toContain('text/plain');
    expect(body).toContain('service="project-service"');
    // collectDefaultMetrics should register at least one process/nodejs metric.
    expect(body).toMatch(/process_cpu_user_seconds_total|nodejs_/);
  });

  it('records HTTP request duration observations with method/route/status labels', async () => {
    const metrics = new MetricsService('project-service');
    metrics.httpRequestDuration.observe({ method: 'GET', route: '/api/v1/projects/:id', status_code: '200' }, 0.042);
    metrics.httpRequestsTotal.inc({ method: 'GET', route: '/api/v1/projects/:id', status_code: '200' });

    const body = await metrics.metrics();
    expect(body).toContain('http_request_duration_seconds');
    expect(body).toContain('method="GET"');
    expect(body).toContain('route="/api/v1/projects/:id"');
    expect(body).toContain('http_requests_total');
  });

  it('scopes metrics to its own registry (two instances do not leak into each other)', async () => {
    const a = new MetricsService('service-a');
    const b = new MetricsService('service-b');
    a.httpRequestsTotal.inc({ method: 'GET', route: '/x', status_code: '200' });

    const bodyA = await a.metrics();
    const bodyB = await b.metrics();
    expect(bodyA).toContain('service="service-a"');
    expect(bodyB).toContain('service="service-b"');
    expect(bodyB).not.toContain('service="service-a"');
  });
});
