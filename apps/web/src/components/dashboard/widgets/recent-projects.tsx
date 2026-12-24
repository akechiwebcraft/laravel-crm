/**
 * Recent Projects — the projects most recently touched.
 */
import Link from 'next/link';
import { FolderOpen } from 'lucide-react';
import { Button } from '@rocketcrm/ui';
import { loadRecentProjects } from '@/lib/dashboard-data';
import { WidgetCard } from '../widget-card';
import { WidgetEmpty } from '../widget-empty';
import { WidgetList } from '../widget-list';

export async function RecentProjects() {
  const items = await loadRecentProjects(6);

  return (
    <WidgetCard
      title="Recent projects"
      icon={<FolderOpen className="size-4 text-muted-foreground" />}
      action={
        <Button asChild variant="ghost" size="sm" className="h-7 text-xs">
          <Link href="/portal/projects">All projects</Link>
        </Button>
      }
    >
      {items.length === 0 ? (
        <WidgetEmpty
          icon={<FolderOpen className="size-5" />}
          message="No recent projects"
          hint="Projects you open will be listed here."
        />
      ) : (
        <WidgetList items={items} />
      )}
    </WidgetCard>
  );
}
