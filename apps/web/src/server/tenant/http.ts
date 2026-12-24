/**
 * Shared envelope-shaping helpers for `src/app/api/tenant/**` route handlers,
 * so those route files can stay thin adapters (parse request -> call a
 * `src/server/tenant/**` function -> shape the response) instead of each
 * re-implementing the `ApiResponse` envelope and error-to-status mapping.
 */
import { NextResponse } from 'next/server';
import type { ApiResponse, ResponseMeta } from '@/lib/types';
import { TenantDomainError } from './errors';

export function ok<T>(
  data: T,
  message = 'OK',
  status = 200,
  meta: ResponseMeta = {},
): NextResponse<ApiResponse<T>> {
  return NextResponse.json({ success: true, message, data, errors: [], meta }, { status });
}

/** 204 No Content — for delete-style endpoints with no response body. */
export function noContent(): NextResponse {
  return new NextResponse(null, { status: 204 });
}

/**
 * Maps a thrown error onto the standard error envelope. Known
 * `TenantDomainError`s (not-found/conflict/validation, see `./errors.ts`)
 * carry their own status/code; anything else is logged and returned as an
 * opaque 500 so backend errors never leak to the client.
 */
export function fail(error: unknown): NextResponse<ApiResponse<null>> {
  if (error instanceof TenantDomainError) {
    return NextResponse.json(
      {
        success: false,
        message: error.message,
        data: null,
        errors: [{ code: error.code, message: error.message, field: error.field }],
        meta: {},
      },
      { status: error.status },
    );
  }

  // eslint-disable-next-line no-console
  console.error('[tenant] unhandled error', error);
  return NextResponse.json(
    {
      success: false,
      message: 'Internal server error',
      data: null,
      errors: [{ code: 'INTERNAL_ERROR', message: 'Internal server error' }],
      meta: {},
    },
    { status: 500 },
  );
}
