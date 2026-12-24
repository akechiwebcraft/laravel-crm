import { timingSafeEqual } from 'node:crypto';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { ErrorCode, INTERNAL_AUTH_HEADER, OBSERVABILITY_EXEMPT_PATH_PATTERN } from '../constants';
import { buildError } from '../http/api-response';

/**
 * Defense-in-depth companion to the NetworkPolicies (doc 05): rejects any
 * request that doesn't carry the shared `x-internal-auth` secret, so a pod
 * reachable despite a policy gap still can't be called with forged identity
 * headers. The gateway is the only party that knows the secret and stamps it
 * on every proxied request (`GatewayMiddleware`); direct callers get 401.
 *
 * `INTERNAL_AUTH_SECRET` is read lazily (not injected) so this middleware
 * needs no module wiring beyond `consumer.apply(InternalAuthMiddleware)`.
 * An unset secret (local/dev default) disables enforcement — mirrors the
 * `@Internal()` guard behavior in `@rocketcrm/authz` until the secret is
 * provisioned everywhere.
 */
@Injectable()
export class InternalAuthMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    if (OBSERVABILITY_EXEMPT_PATH_PATTERN.test(requestPath(req))) {
      next();
      return;
    }

    const secret = process.env.INTERNAL_AUTH_SECRET;
    if (!secret) {
      next();
      return;
    }

    const provided = req.header(INTERNAL_AUTH_HEADER);
    if (!provided || !constantTimeEquals(provided, secret)) {
      res
        .status(401)
        .json(
          buildError(
            [
              {
                code: ErrorCode.INTERNAL_AUTH_REQUIRED,
                message: 'Missing or invalid internal service authentication',
              },
            ],
            'Internal service authentication required',
            { timestamp: new Date().toISOString() },
          ),
        );
      return;
    }

    next();
  }
}

/**
 * The full request path, independent of where the middleware was mounted.
 *
 * `req.path` is relative to the mount point. Nest's
 * `consumer.apply(...).forRoutes('*')` registers the middleware per matched
 * route (Express `app.use('/api/v1/health/liveness', mw)`), so inside `use()`
 * `req.path` is just `'/'` — never the URL the caller asked for. Matching the
 * observability exemption against it therefore never fired for ANY real route:
 * with INTERNAL_AUTH_SECRET set (mandatory in production), every
 * `/health`/`/metrics` request was answered 401. Docker healthchecks and
 * Kubernetes readiness/liveness probes send no `x-internal-auth` header, so
 * every service stayed permanently unhealthy — compose never satisfies
 * `depends_on: service_healthy`, and on Kubernetes pods never go Ready and are
 * then killed by the liveness probe.
 *
 * `originalUrl` is the untouched request target, so it is what the exemption
 * must be tested against. The query string is stripped so `?foo=/health`
 * cannot smuggle a match, and it falls back to `url`/`path` for non-Express
 * adapters and hand-built test doubles.
 */
function requestPath(req: Request): string {
  const raw = req.originalUrl ?? req.url ?? req.path ?? '';
  const q = raw.indexOf('?');
  return q === -1 ? raw : raw.slice(0, q);
}

/** Constant-time string compare; false on length mismatch without early exit. */
function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    timingSafeEqual(bufA, bufA);
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
