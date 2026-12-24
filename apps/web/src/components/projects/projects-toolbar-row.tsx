'use client';

/**
 * The Projects list toolbar row — "Total Projects (n)", the search box, the
 * pager and the Current / Pending for Closure / Past segmented control with a
 * sort popover behind the funnel icon. Ported from
 * apps/portal/src/components/projects/projects-toolbar-row.tsx — unlike the
 * source (shared by its Client and Internal projects pages), apps/web only
 * has the one Projects list this pass, so there's a single caller.
 */
import Link from 'next/link';
import { SegmentedTabs } from '@rocketcrm/ui';
import { SearchInput } from '@/components/shared/search-input';
import { ListPagination } from '@/components/shared/list-pagination';
import { SortPopover } from './sort-popover';
import { PROJECT_SEGMENTS, type ProjectSegment } from './project-segments';

export function ProjectsToolbarRow({
  totalItems,
  page,
  totalPages,
  pageSize,
  basePath,
  segment,
}: {
  totalItems: number;
  page: number;
  totalPages: number;
  pageSize: number;
  basePath: string;
  segment: ProjectSegment;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">
          Total Projects&ensp;<span className="font-bold">({totalItems})</span>
        </h2>
        <div className="mx-auto w-full max-w-sm">
          <SearchInput placeholder="Search" />
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <ListPagination page={page} totalPages={totalPages} totalItems={totalItems} pageSize={pageSize} noun="project" nounPlural="projects" />
          <div className="flex items-center gap-2">
            <SegmentedTabs
              as={Link}
              activeKey={segment}
              items={PROJECT_SEGMENTS.map((entry) => ({
                key: entry.key,
                label: entry.label,
                href: entry.key === 'current' ? basePath : `${basePath}?segment=${entry.key}`,
              }))}
            />
            <SortPopover />
          </div>
        </div>
      </div>
    </div>
  );
}
