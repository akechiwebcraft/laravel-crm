'use client';

/**
 * First-run onboarding checklist (doc 07 FR5) — one of the two widgets the
 * 2026-09-29 dashboard port left out because `useSession()`/`useRbac()`
 * didn't exist in apps/web yet (see docs/MASTER_PROGRESS.md). Both now do
 * (src/components/providers/{session-provider,use-rbac}.ts), so this is
 * wired the same way apps/portal's copy is: shown once after signup,
 * dismissible, resumable (`resetOnboarding()` — no UI wires it back up yet,
 * matching the source, which only exposes it from a user menu this app
 * doesn't have either).
 *
 * Two real differences from
 * apps/portal/src/components/dashboard/widgets/onboarding-widget.tsx, both
 * because the pages the source links to don't exist in apps/web yet rather
 * than because the behavior changed:
 *   - "Complete your profile" has no `href` — apps/web has no `/portal/
 *     settings` page. `OnboardingChecklist` renders an item with neither
 *     `href` nor `onSelect` as a plain status row (see
 *     packages/ui/src/components/patterns/onboarding-checklist.tsx), so this
 *     honestly shows as done/not-done without linking anywhere that 404s.
 *   - the source's "Explore your modules" item (permission-gated on
 *     `crm.lead.read`/`project.read`/`timesheet.read`, linking to
 *     `/dashboard`) is dropped outright: apps/web has ported no CRM/project/
 *     timesheet pages yet, so there is nothing beyond the dashboard itself to
 *     "explore" — a self-link back to the page you're already on isn't a
 *     real onboarding step, and gating on permissions for modules that don't
 *     exist here would be exactly the "fake it" case the task warns against.
 *     Re-add it once any one of those modules is ported (Phase 3).
 */
import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { OnboardingChecklist, type OnboardingChecklistItem } from '@rocketcrm/ui';
import { useSession } from '@/components/providers/session-provider';
import { dismissOnboarding, isOnboardingDismissed } from '@/lib/onboarding';

export function OnboardingWidget() {
  const { user } = useSession();
  const params = useSearchParams();

  const [dismissed, setDismissed] = React.useState(true);
  const [profileDone, setProfileDone] = React.useState(Boolean(user.firstName && user.lastName));
  const [triedSearch, setTriedSearch] = React.useState(false);

  React.useEffect(() => {
    // Force it open right after accepting an invitation, even if a stale
    // dismissal exists from a previous session on this device. One-time
    // localStorage hydration (SSR-safe — matches the source's own pattern).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDismissed(params.get('welcome') === '1' ? false : isOnboardingDismissed());
  }, [params]);

  if (dismissed) return null;

  const items: OnboardingChecklistItem[] = [
    {
      id: 'profile',
      label: 'Complete your profile',
      description: 'Add your name so teammates recognize you.',
      done: profileDone,
    },
    {
      id: 'search',
      label: 'Try Cmd-K search',
      description: 'Press ⌘K (or Ctrl K) to jump anywhere.',
      done: triedSearch,
      onSelect: () => setTriedSearch(true),
    },
  ];

  return (
    <OnboardingChecklist
      title={`Welcome, ${user.firstName || user.email.split('@')[0]}!`}
      description="A few quick things to make AKechi CRM feel like home."
      items={items}
      onDismiss={() => {
        dismissOnboarding();
        setDismissed(true);
      }}
    />
  );
}
