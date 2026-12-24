import type { NodeSDK } from '@opentelemetry/sdk-node';

describe('initTracing', () => {
  const ORIGINAL_ENV = { ...process.env };
  let activeSdk: NodeSDK | undefined;

  afterEach(async () => {
    if (activeSdk) {
      await activeSdk.shutdown().catch(() => undefined);
      activeSdk = undefined;
    }
    process.env = { ...ORIGINAL_ENV };
    jest.resetModules();
  });

  it('is a no-op (returns undefined) outside production when no OTLP endpoint is configured', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    const { initTracing } = await import('./tracing');
    expect(initTracing('project-service')).toBeUndefined();
  });

  it('fails fast in production when OTEL_EXPORTER_OTLP_ENDPOINT is unset', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    const { initTracing } = await import('./tracing');
    expect(() => initTracing('project-service')).toThrow();
  });

  it('starts the SDK when an OTLP endpoint is configured', async () => {
    process.env.NODE_ENV = 'development';
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = 'http://otel-collector:4318';
    const { initTracing } = await import('./tracing');
    activeSdk = initTracing('project-service');
    expect(activeSdk).toBeDefined();
  });

  it('rejects a malformed OTLP endpoint URL', async () => {
    process.env.NODE_ENV = 'development';
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = 'not-a-url';
    const { initTracing } = await import('./tracing');
    expect(() => initTracing('project-service')).toThrow();
  });
});
