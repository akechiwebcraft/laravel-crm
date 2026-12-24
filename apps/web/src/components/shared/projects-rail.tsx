/**
 * Left "Projects Name" rail used by My Timesheets (and, in apps/portal, the
 * Reportees approvals page — not ported here; see the timesheets page's own
 * comment) — a white panel listing project names; the selected one gets the
 * lavender wash, purple text and a purple left bar. Server-renderable:
 * selection is a URL search param so the page re-filters on the server.
 *
 * Ported near-verbatim from apps/portal/src/components/shared/projects-rail.tsx.
 */
import Link from 'next/link';
import { cn } from '@rocketcrm/ui';

export interface RailProject {
  id: string;
  name: string;
}

export function ProjectsRail({
  projects,
  activeId,
  basePath,
  param = 'project',
  otherParams = {},
  className,
}: {
  projects: RailProject[];
  activeId?: string;
  basePath: string;
  param?: string;
  /** Search params to preserve when switching projects (e.g. the active tab). */
  otherParams?: Record<string, string | undefined>;
  className?: string;
}) {
  const hrefFor = (id: string) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(otherParams)) {
      if (value) params.set(key, value);
    }
    params.set(param, id);
    return `${basePath}?${params.toString()}`;
  };

  return (
    <aside
      className={cn(
        'flex w-full shrink-0 flex-col self-start overflow-hidden rounded-xl border bg-card shadow-sm lg:w-72',
        className,
      )}
    >
      <h2 className="border-b px-4 py-3.5 text-sm font-semibold">Projects Name</h2>
      {projects.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">No projects yet.</p>
      ) : (
        <nav className="flex max-h-[60vh] flex-col overflow-y-auto py-1 lg:max-h-none" aria-label="Projects">
          {projects.map((project) => {
            const active = project.id === activeId;
            return (
              <Link
                key={project.id}
                href={hrefFor(project.id)}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  'border-l-4 px-4 py-3 text-sm transition-colors',
                  active
                    ? 'border-brand bg-brand-soft font-semibold text-brand'
                    : 'border-transparent font-medium text-foreground/85 hover:bg-muted',
                )}
              >
                {project.name}
              </Link>
            );
          })}
        </nav>
      )}
    </aside>
  );
}
