'use client';

/**
 * Doc 22 — feature-flag context for Next.js BFFs. The BFF resolves the
 * tenant's flag set at session start (cached, 60s TTL on the server side) and
 * passes it down as a React context. Nav items, pages, and widgets declare a
 * `flag` field in their config registries; both `flag` and `permission` must
 * pass to render.
 */
import * as React from 'react';

export type FlagSet = Record<string, boolean>;

const FlagsContext = React.createContext<FlagSet>({});

export interface FlagsProviderProps {
  flags: FlagSet;
  children: React.ReactNode;
}

/** Wraps the app shell with the tenant's resolved flag set. */
export function FlagsProvider({ flags, children }: FlagsProviderProps) {
  return <FlagsContext.Provider value={flags}>{children}</FlagsContext.Provider>;
}

/** Returns `true` when the named flag is enabled for the current tenant. */
export function useFlag(key: string): boolean {
  const flags = React.useContext(FlagsContext);
  return Boolean(flags[key]);
}

/** Returns the full flag set (for batch checks or debugging). */
export function useFlags(): FlagSet {
  return React.useContext(FlagsContext);
}
