/**
 * Server-side client for the Laravel API (apps/api), which is
 * now this app's backend: every src/server/** module reads and writes through
 * it instead of querying @rocketcrm/db directly.
 *
 * The caller's Sanctum token lives in the httpOnly `rc_access` cookie (written
 * by /api/auth/login) and is sent as a Bearer token. Laravel enforces
 * authentication, permissions and tenant scoping on every call; nothing here
 * is a security boundary of its own.
 */
import { cookies } from 'next/headers';
import { COOKIE } from '@/lib/session';
import type { PaginationMeta } from '../shared/pagination';

/** e.g. http://localhost/akechi-crm-api/api/v1 (no trailing slash). */
export const LARAVEL_API_URL = (
  process.env.LARAVEL_API_URL ?? 'http://localhost/akechi-crm-api/api/v1'
).replace(/\/+$/, '');

const TIMEOUT_MS = 15_000;

export interface LaravelEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  errors: { code?: string; message?: string; field?: string }[] | Record<string, unknown> | null;
  meta: Record<string, unknown> & { pagination?: PaginationMeta };
}

/** A non-2xx answer from Laravel (or no answer at all: status 502). */
export class LaravelError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = 'LaravelError';
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

export interface LaravelRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Query;
  body?: unknown;
  /** Defaults to the signed-in caller's token; `null` sends none (public routes). */
  token?: string | null;
  headers?: Record<string, string>;
}

function buildUrl(path: string, query?: Query): string {
  const url = new URL(`${LARAVEL_API_URL}/${path.replace(/^\/+/, '')}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
  }
  return url.toString();
}

function firstErrorCode(body: Partial<LaravelEnvelope<unknown>> | null): string | undefined {
  const errors = body?.errors;
  if (Array.isArray(errors)) return errors[0]?.code;
  return undefined;
}

/** Calls Laravel and returns the whole envelope; throws LaravelError on anything but 2xx. */
export async function laravelRequest<T>(path: string, req: LaravelRequest = {}): Promise<LaravelEnvelope<T>> {
  const token = req.token === undefined ? (await cookies()).get(COOKIE.access)?.value : req.token;
  const headers: Record<string, string> = { Accept: 'application/json', ...req.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (req.body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(buildUrl(path, req.query), {
      method: req.method ?? 'GET',
      headers,
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new LaravelError(502, 'The backend API is not reachable', 'BACKEND_UNAVAILABLE');
  }

  const body = (await res.json().catch(() => null)) as LaravelEnvelope<T> | null;
  if (!res.ok || !body) {
    throw new LaravelError(
      res.ok ? 502 : res.status,
      body?.message || `Backend request failed (${res.status})`,
      firstErrorCode(body) ?? (res.status === 401 ? 'UNAUTHENTICATED' : 'BACKEND_ERROR'),
    );
  }
  return body;
}

/** Calls Laravel and returns just `data`. */
export async function laravel<T>(path: string, req: LaravelRequest = {}): Promise<T> {
  return (await laravelRequest<T>(path, req)).data;
}

/** A paginated list: its items and the pagination meta Laravel sends with them. */
export async function laravelPage<T>(
  path: string,
  query: Query = {},
): Promise<{ items: T[]; pagination: PaginationMeta }> {
  const env = await laravelRequest<T[]>(path, { query });
  const items = env.data ?? [];
  const pagination = env.meta?.pagination ?? {
    page: 1,
    pageSize: items.length,
    totalItems: items.length,
    totalPages: 1,
    hasNextPage: false,
    hasPreviousPage: false,
  };
  return { items, pagination };
}

/** Laravel sends calendar dates as YYYY-MM-DD; the original shapes carry full ISO timestamps. */
export function dateToIso(value: string | null | undefined): string | null {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : new Date(value).toISOString();
}

/** Integer cents (Laravel) to the major-unit amount the original shapes use. */
export function centsToAmount(cents: number | null | undefined): number | undefined {
  return typeof cents === 'number' ? cents / 100 : undefined;
}

/** Laravel's "-fieldName" sort keys, translated through `map` (unknown keys are dropped). */
export function mapSort(sort: string | undefined, map: Record<string, string>): string | undefined {
  if (!sort) return undefined;
  const desc = sort.startsWith('-');
  const field = map[desc ? sort.slice(1) : sort];
  return field ? `${desc ? '-' : ''}${field}` : undefined;
}
