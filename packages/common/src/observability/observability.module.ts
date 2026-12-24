import { type DynamicModule, type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { MetricsController } from './metrics.controller';
import { MetricsMiddleware } from './metrics.middleware';
import { MetricsService } from './metrics.service';

export interface ObservabilityModuleOptions {
  /** Becomes the `service` label on every metric this process exports. */
  serviceName: string;
}

/**
 * Wires Prometheus metrics for a service in one line: `GET /metrics`, default
 * process metrics, and an HTTP request-duration histogram/counter recorded
 * for every request. Self-contained — implements `NestModule` so the request
 * middleware applies globally without the importing `AppModule` needing to
 * add it to its own `consumer.apply(...)` chain (doc 09).
 */
@Module({})
export class ObservabilityModule implements NestModule {
  static forRoot(options: ObservabilityModuleOptions): DynamicModule {
    return {
      module: ObservabilityModule,
      global: true,
      controllers: [MetricsController],
      providers: [
        { provide: MetricsService, useFactory: () => new MetricsService(options.serviceName) },
        MetricsMiddleware,
      ],
      exports: [MetricsService],
    };
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(MetricsMiddleware).forRoutes('*');
  }
}
