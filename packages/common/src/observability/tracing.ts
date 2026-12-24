/**
 * OpenTelemetry bootstrap (doc 09). Import this from a SEPARATE subpath
 * (`@rocketcrm/common/tracing`), never the package's main barrel, and call
 * `initTracing()` as the very first statement in `main.ts` — before any other
 * import. OTel's auto-instrumentation patches modules (`http`, `express`,
 * `@prisma/client`'s tracing helper, `pg`, `ioredis`, `pino`, ...) at
 * `require()` time via `require-in-the-middle`; if those modules are already
 * loaded (e.g. transitively through `./app.module`) before the SDK starts,
 * the patch never applies and spans silently stop appearing. TypeScript
 * compiled to CommonJS preserves statement order exactly as written (verified
 * empirically — imports are NOT hoisted past interleaved code), so:
 *
 *   import 'reflect-metadata';
 *   import { initTracing } from '@rocketcrm/common/tracing';
 *   initTracing(process.env.MY_SERVICE_NAME ?? 'my-service');
 *   import { NestFactory } from '@nestjs/core';   // safe: required after
 *   ...
 */
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { PrismaInstrumentation } from '@prisma/instrumentation';
import { otelEnvSchema } from '@rocketcrm/config';

let sdk: NodeSDK | undefined;

/**
 * Starts the OTel NodeSDK and returns it, or returns `undefined` when tracing
 * is disabled (`OTEL_EXPORTER_OTLP_ENDPOINT` unset) — the app must still boot
 * without a collector (doc 09 edge case). Fails fast in production
 * (`otelEnvSchema`, mirroring `authzEnvSchema`): an observability platform
 * silently missing all traces is a worse failure mode than refusing to boot.
 */
export function initTracing(serviceName: string): NodeSDK | undefined {
  const env = otelEnvSchema.parse(process.env);
  const endpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (!endpoint) {
    return undefined;
  }

  sdk = new NodeSDK({
    serviceName,
    traceExporter: new OTLPTraceExporter({ url: `${endpoint}/v1/traces` }),
    instrumentations: [
      getNodeAutoInstrumentations({
        // Extremely chatty (every fs call becomes a span) and rarely useful.
        '@opentelemetry/instrumentation-fs': { enabled: false },
      }),
      new PrismaInstrumentation(),
    ],
  });

  sdk.start();

  process.on('SIGTERM', () => {
    void sdk?.shutdown().catch(() => undefined);
  });

  return sdk;
}
