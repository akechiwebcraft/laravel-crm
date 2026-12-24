/**
 * Empty-state layout for zero-data pages and unbuilt modules. A thin,
 * opinionated wrapper over the design-system EmptyState that centers it in
 * the content area. Ported verbatim from
 * apps/portal/src/components/layout/empty-layout.tsx.
 */
import * as React from 'react';
import { EmptyState } from '@rocketcrm/ui';

export interface EmptyLayoutProps {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}

export function EmptyLayout({ icon, title, description, action }: EmptyLayoutProps) {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <EmptyState icon={icon} title={title} description={description} action={action} />
    </div>
  );
}
