import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { RequestContext } from '../context/request-context';
import { type ApiResponse, buildSuccess } from './api-response';

/**
 * Wraps every successful controller return value in the standard envelope.
 * Controllers/services return plain data; the interceptor adds
 * success/message/errors/meta and stamps correlationId + timestamp.
 *
 * If a handler already returns a fully-formed ApiResponse (has a boolean
 * `success` field), it is passed through untouched.
 */
@Injectable()
export class ResponseTransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T>>
{
  intercept(_context: ExecutionContext, next: CallHandler<T>): Observable<ApiResponse<T>> {
    return next.handle().pipe(
      map((payload): ApiResponse<T> => {
        const meta = {
          correlationId: RequestContext.correlationId,
          timestamp: new Date().toISOString(),
        };

        if (isApiResponse(payload)) {
          return {
            ...payload,
            meta: { ...meta, ...payload.meta },
          } as ApiResponse<T>;
        }

        return buildSuccess(payload as T, 'OK', meta);
      }),
    );
  }
}

function isApiResponse(value: unknown): value is ApiResponse<unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'success' in value &&
    typeof (value as { success: unknown }).success === 'boolean' &&
    'data' in value &&
    'errors' in value
  );
}
