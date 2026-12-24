'use client';

/**
 * The application command palette (⌘K). Open state is shared via the palette
 * provider so the header search button can trigger it too. Groups are built
 * from the RBAC-filtered navigation plus a set of global actions (theme,
 * sign out). Ported from apps/portal/src/components/shell/command-palette.tsx
 * — the icons here come straight off `PortalNavItem.icon` (a real
 * `LucideIcon` reference) rather than through a string→icon `resolveIcon`
 * lookup, since apps/web's nav items store the component directly (see
 * src/lib/portal-nav.ts) and there's no second consumer needing a string key
 * yet.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, Moon, Sun } from 'lucide-react';
import { CommandPalette as UICommandPalette, useTheme, type CommandPaletteGroup } from '@rocketcrm/ui';
import { usePalette } from '@/components/providers/command-palette-provider';
import { useSession } from '@/components/providers/session-provider';
import { useVisibleNav } from './use-visible-nav';

export function CommandPalette() {
  const { open, setOpen } = usePalette();
  const router = useRouter();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { logout } = useSession();
  const sections = useVisibleNav();

  const groups = React.useMemo<CommandPaletteGroup[]>(() => {
    const navGroups: CommandPaletteGroup[] = sections.map((section) => ({
      heading: section.label ?? 'Navigation',
      items: section.items.map((item) => ({
        label: item.label,
        icon: item.icon,
        onSelect: () => router.push(item.href),
      })),
    }));

    const actions: CommandPaletteGroup = {
      heading: 'Actions',
      items: [
        {
          label: resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
          icon: resolvedTheme === 'dark' ? Sun : Moon,
          onSelect: toggleTheme,
        },
        {
          label: 'Sign out',
          icon: LogOut,
          onSelect: () => {
            void logout();
          },
        },
      ],
    };

    return [...navGroups, actions];
  }, [sections, router, resolvedTheme, toggleTheme, logout]);

  return (
    <UICommandPalette
      open={open}
      onOpenChange={setOpen}
      groups={groups}
      placeholder="Search pages and actions…"
    />
  );
}
