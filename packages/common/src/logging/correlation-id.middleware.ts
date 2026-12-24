import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { nanoid } from 'nanoid';
import {
  CORRELATION_ID_HEADER,
  RESTORE_OF_HEADER,
  TENANT_ID_HEADER,
  USER_ID_HEADER,
  WORKFLOW_ACTOR_HEADER,
} from '../constants';
import { RequestContext } from '../context/request-context';

/**
 * Establishes per-request ambient context. Reuses an inbound correlation id
 * (set by the gateway/upstream) or mints a new one, echoes it back on the
 * response, and binds the context for the lifetime of the request so the
 * logger and downstream code can read it.
 */
@Injectable()
export class CorrelationIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const incoming = req.header(CORRELATION_ID_HEADER);
    const correlationId = incoming && incoming.trim() ? incoming.trim() : nanoid();

    res.setHeader(CORRELATION_ID_HEADER, correlationId);

    RequestContext.run(
      {
        correlationId,
        tenantId: req.header(TENANT_ID_HEADER) || undefined,
        userId: req.header(USER_ID_HEADER) || undefined,
        ip: req.ip,
        userAgent: req.header('user-agent') || undefined,
        method: req.method,
        route: req.path,
        restoreOf: req.header(RESTORE_OF_HEADER) || undefined,
        workflowActor: req.header(WORKFLOW_ACTOR_HEADER) || undefined,
      },
      () => next(),
    );
  }
}
