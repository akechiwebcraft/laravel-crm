import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { MetricsService } from './metrics.service';

/**
 * Prometheus scrape endpoint. Exempted from the authz `PermissionsGuard` by
 * path (see `OBSERVABILITY_EXEMPT_PATH_PATTERN`) rather than a `@Public()`
 * decorator, since `@rocketcrm/common` cannot depend on `@rocketcrm/authz`
 * (the reverse dependency already exists). Network-restricted to the
 * Prometheus scraper via the doc 05 NetworkPolicy scrape allowance.
 *
 * Uses `@Res()` in full (non-passthrough) mode so the every-service global
 * `ResponseTransformInterceptor` doesn't wrap the Prometheus exposition text
 * in the standard `{ success, data, ... }` JSON envelope — Prometheus expects
 * the raw `# HELP...` text as the entire response body.
 */
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get()
  async get(@Res() res: Response): Promise<void> {
    const body = await this.metrics.metrics();
    res.setHeader('Content-Type', this.metrics.contentType);
    res.end(body);
  }
}
