/**
 * Forbidden (403). `src/lib/middleware/rbac.ts`'s `authorize()` rewrites here
 * when an authenticated user lacks the permission a route requires, so it
 * renders inside the portal shell (that middleware/route-table machinery has
 * existed since collapse-plan Phase 1, but `ROUTE_RULES.portal` was empty
 * until this pass added the Projects route's `project.read` rule — so this
 * page never had a real path to be rewritten to before, and its absence was
 * dormant rather than fixed: a permission-denied user would have 404'd
 * instead of seeing a real "access denied" page. Added now, alongside the
 * first rule that can actually trigger the rewrite, rather than left for
 * whoever adds the next gated route.
 *
 * Ported from apps/portal/src/app/(portal)/403/page.tsx.
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldX } from 'lucide-react';
import { Button } from '@rocketcrm/ui';
import { EmptyLayout } from '@/components/layout/empty-layout';

export const metadata: Metadata = {
  title: 'Access denied',
};

export default function ForbiddenPage() {
  return (
    <EmptyLayout
      icon={<ShieldX className="size-6 text-destructive" />}
      title="Access denied"
      description="You don't have permission to view this page. If you think this is a mistake, contact your workspace administrator."
      action={
        <Button asChild variant="outline">
          <Link href="/portal/dashboard">Back to home</Link>
        </Button>
      }
    />
  );
}
