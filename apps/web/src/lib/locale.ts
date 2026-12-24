/**
 * Doc 21 — i18n locale resolution.
 *
 * The active locale is NOT re-derived from scratch on every request (that
 * would mean a tenant-settings + user-profile fetch on every page render).
 * Instead it is computed once — at login, and whenever the user changes their
 * preference — and snapshotted into a small non-httpOnly cookie
 * (`rc_locale`), the same "compute once, cache in a cookie" shape the session
 * already uses for the active tenant/org/workspace selection. Precedence:
 * user preference > tenant default (`TenantSettings.locale`) > "en".
 */
import { cookies } from 'next/headers';
import type { RocketCrmSdk } from '@rocketcrm/sdk';

export const SUPPORTED_LOCALES = ['en', 'es', 'ar'] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = 'en';

/** Locales that read right-to-left. */
const RTL_LOCALES = new Set<AppLocale>(['ar']);

export const LOCALE_COOKIE = 'rc_locale';

export function isSupportedLocale(value: string | undefined | null): value is AppLocale {
  return !!value && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

export function localeDirection(locale: string): 'ltr' | 'rtl' {
  return RTL_LOCALES.has(locale as AppLocale) ? 'rtl' : 'ltr';
}

/** Narrow a BCP-47-ish tag (e.g. "en-US") down to a supported base locale, else the default. */
export function normalizeLocale(value: string | undefined | null): AppLocale {
  if (!value) return DEFAULT_LOCALE;
  const base = value.split('-')[0].toLowerCase();
  return isSupportedLocale(base) ? base : DEFAULT_LOCALE;
}

/** Read the effective locale snapshotted at login / last preference change. Server-only. */
export async function getActiveLocale(): Promise<AppLocale> {
  const jar = await cookies();
  return normalizeLocale(jar.get(LOCALE_COOKIE)?.value);
}

const localeCookieOptions = {
  httpOnly: false as const,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 60 * 60 * 24 * 365,
};

export async function setActiveLocale(locale: AppLocale): Promise<void> {
  const jar = await cookies();
  jar.set(LOCALE_COOKIE, locale, localeCookieOptions);
}

/**
 * Compute the effective locale at login time: user profile preference wins,
 * else the tenant's default (`TenantSettings.locale`), else "en". Best
 * effort — a failed lookup never blocks sign-in, it just falls further down
 * the chain.
 *
 * Known limitation: `UserProfile.locale` (identity-service) is a
 * non-nullable column defaulting to "en", so there is no way to distinguish
 * "the user explicitly chose English" from "nobody has ever set this field"
 * without a schema change out of this doc's scope. Any profile locale value
 * is therefore treated as an explicit preference (it always exists once a
 * profile row does) — the tenant-default layer applies only when the
 * profile lookup itself fails or returns nothing.
 */
export async function computeLoginLocale(
  sdk: RocketCrmSdk,
  opts: { tenantId: string; userLocale?: string | null },
): Promise<AppLocale> {
  if (opts.userLocale) return normalizeLocale(opts.userLocale);
  const tenantSettings = await sdk.tenant
    .getSettings(opts.tenantId)
    .then((r) => r.data)
    .catch(() => null);
  return normalizeLocale(tenantSettings?.locale);
}
