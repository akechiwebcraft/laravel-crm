'use client';

/**
 * Shares the global ⌘K command-palette open state across the shell, so both
 * the keyboard shortcut (wired by @rocketcrm/ui's `useCommandPalette` hook)
 * and any header search affordance can open it. Ported verbatim from
 * apps/portal/src/components/providers/command-palette-provider.tsx.
 */
import * as React from 'react';
import { useCommandPalette } from '@rocketcrm/ui';

interface PaletteState {
  open: boolean;
  setOpen: (open: boolean) => void;
  openPalette: () => void;
  closePalette: () => void;
}

const Ctx = React.createContext<PaletteState | undefined>(undefined);

export function CommandPaletteProvider({ children }: { children: React.ReactNode }) {
  const { open, setOpen } = useCommandPalette();

  const value = React.useMemo<PaletteState>(
    () => ({
      open,
      setOpen,
      openPalette: () => setOpen(true),
      closePalette: () => setOpen(false),
    }),
    [open, setOpen],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePalette(): PaletteState {
  const ctx = React.useContext(Ctx);
  if (ctx === undefined) {
    throw new Error('usePalette must be used within a <CommandPaletteProvider>');
  }
  return ctx;
}
