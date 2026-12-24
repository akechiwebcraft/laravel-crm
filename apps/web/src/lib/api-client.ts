/**
 * Browser-side API client. It only ever calls THIS app's /api BFF routes —
 * never the gateway directly — so it needs no token (the httpOnly cookies ride
 * along automatically) and refresh is handled server-side by the BFF proxy.
 *
 * It's still built on @rocketcrm/sdk's ApiClient (no direct fetch): the browser
 * gets correlation ids, retry and unified SdkError handling for free. Auth/
 * refresh are disabled here because the BFF owns them.
 *
 * Ported from apps/portal/src/lib/api-client.ts with one required change:
 * `baseURL` must carry next.config.mjs's basePath. A relative '' base resolves
 * a leading-slash path from the browser's *origin root*, not from the
 * basePath — the same gotcha src/lib/marketing/config.ts's `publicConfig`
 * comment already documents for the marketing branch's own fetch calls.
 *
 * It reads NEXT_PUBLIC_BASE_PATH, the single source of truth next.config.mjs
 * also derives `basePath`/`assetPrefix` from, rather than repeating a literal
 * that could drift out of step with it. Empty in production, where the app
 * owns its origin (crm.akechiwebcraft.com); '/akechi-crm' when it runs behind
 * the root site's Multi-Zones proxy. `process.env.NEXT_PUBLIC_*` is inlined
 * into the browser bundle at build time, so this is a constant at runtime.
 */
import { ApiClient, SdkError, createConsoleLogger } from '@rocketcrm/sdk';

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

// baseURL BASE_PATH + apiPrefix '/api' → calls resolve to same-origin
// BASE_PATH/api/** routes, matching where this app's own API routes live
// once basePath is applied.
const client = new ApiClient({
  baseURL: BASE_PATH,
  apiPrefix: '/api',
  autoRefresh: false,
  logger: createConsoleLogger('silent'),
});

export { SdkError as ClientApiError };

export const api = {
  get: <T>(path: string) => client.get<T>(path),
  post: <T>(path: string, data?: unknown, opts?: { headers?: Record<string, string> }) =>
    client.post<T>(path, data, opts),
  patch: <T>(path: string, data?: unknown, opts?: { headers?: Record<string, string> }) =>
    client.patch<T>(path, data, opts),
  put: <T>(path: string, data?: unknown, opts?: { headers?: Record<string, string> }) =>
    client.put<T>(path, data, opts),
  del: <T>(path: string) => client.del<T>(path),
};
