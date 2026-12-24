/**
 * Standard AKechi CRM API response envelope.
 * Every external endpoint returns this shape:
 *   { success, message, data, errors, meta }
 */

export interface ApiError {
  /** Stable machine-readable code, e.g. "VALIDATION_ERROR". */
  code: string;
  /** Human-readable message. */
  message: string;
  /** Optional field path for validation errors, e.g. "email". */
  field?: string;
}

export interface ResponseMeta {
  /** Correlation id propagated across services for tracing. */
  correlationId?: string;
  /** ISO-8601 timestamp the response was generated. */
  timestamp?: string;
  /** Pagination metadata when the payload is a page. */
  pagination?: PaginationMeta;
  /** Arbitrary additional metadata. */
  [key: string]: unknown;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data: T | null;
  errors: ApiError[];
  meta: ResponseMeta;
}

export function buildSuccess<T>(
  data: T,
  message = 'OK',
  meta: ResponseMeta = {},
): ApiResponse<T> {
  return {
    success: true,
    message,
    data,
    errors: [],
    meta,
  };
}

export function buildError(
  errors: ApiError[],
  message = 'Request failed',
  meta: ResponseMeta = {},
): ApiResponse<null> {
  return {
    success: false,
    message,
    data: null,
    errors,
    meta,
  };
}
