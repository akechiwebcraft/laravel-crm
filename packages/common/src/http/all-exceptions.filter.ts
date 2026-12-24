import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ErrorCode } from '../constants';
import { RequestContext } from '../context/request-context';
import { type ApiError, type ApiResponse, buildError } from './api-response';

/**
 * Catches every thrown error and renders the standard error envelope.
 * - DomainException / HttpException payloads with a `code` are surfaced as-is.
 * - class-validator errors (array of messages) become field-level ApiErrors.
 * - Anything else is masked as INTERNAL_ERROR (details logged, not leaked).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const { status, errors, message } = this.normalize(exception);

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `${request.method} ${request.url} -> ${status}: ${message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    const body: ApiResponse<null> = buildError(errors, message, {
      correlationId: RequestContext.correlationId,
      timestamp: new Date().toISOString(),
      path: request.url,
    });

    response.status(status).json(body);
  }

  private normalize(exception: unknown): {
    status: number;
    errors: ApiError[];
    message: string;
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const res = exception.getResponse();
      return this.fromHttpException(status, res, exception.message);
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
      errors: [{ code: ErrorCode.INTERNAL_ERROR, message: 'Internal server error' }],
    };
  }

  private fromHttpException(
    status: number,
    res: string | object,
    fallbackMessage: string,
  ): { status: number; errors: ApiError[]; message: string } {
    const defaultCode = this.statusToCode(status);

    if (typeof res === 'string') {
      return { status, message: res, errors: [{ code: defaultCode, message: res }] };
    }

    const payload = res as Record<string, unknown>;

    // class-validator: { message: string[] , error, statusCode }
    if (Array.isArray(payload.message)) {
      const errors = (payload.message as string[]).map<ApiError>((m) => ({
        code: ErrorCode.VALIDATION_ERROR,
        message: m,
      }));
      return { status, message: 'Validation failed', errors };
    }

    // DomainException: { code, message, field? }
    const message = (payload.message as string) ?? fallbackMessage;
    const code = (payload.code as string) ?? defaultCode;
    const field = payload.field as string | undefined;
    return { status, message, errors: [{ code, message, field }] };
  }

  private statusToCode(status: number): string {
    switch (status) {
      case HttpStatus.UNAUTHORIZED:
        return ErrorCode.UNAUTHORIZED;
      case HttpStatus.FORBIDDEN:
        return ErrorCode.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return ErrorCode.NOT_FOUND;
      case HttpStatus.CONFLICT:
        return ErrorCode.CONFLICT;
      case HttpStatus.UNPROCESSABLE_ENTITY:
        return ErrorCode.VALIDATION_ERROR;
      case HttpStatus.TOO_MANY_REQUESTS:
        return ErrorCode.RATE_LIMITED;
      default:
        return status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.VALIDATION_ERROR;
    }
  }
}
