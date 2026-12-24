import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { MetricsService } from './metrics.service';

/**
 * Records one HTTP request-duration observation per response. Hooks
 * `res.on('finish')` rather than wrapping the Nest interceptor chain so the
 * status code is always the one actually sent to the client — including
 * responses rewritten by `AllExceptionsFilter`, which run after interceptors
 * see the (still-200) response object.
 */
@Injectable()
export class MetricsMiddleware implements NestMiddleware {
  constructor(private readonly metrics: MetricsService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      const labels = {
        method: req.method,
        route: routeTemplate(req),
        status_code: String(res.statusCode),
      };
      this.metrics.httpRequestDuration.observe(labels, seconds);
      this.metrics.httpRequestsTotal.inc(labels);
    });
    next();
  }
}

/**
 * Low-cardinality route label: the matched route pattern (e.g. `/:id`), not
 * the raw URL — avoids one Prometheus series per record id (doc 09 edge case:
 * "high-cardinality label protection").
 */
function routeTemplate(req: Request): string {
  const base = req.baseUrl ?? '';
  const matched = (req.route as { path?: string } | undefined)?.path;
  if (!matched) return req.path || 'unknown';
  return `${base}${matched}` || 'unknown';
}
