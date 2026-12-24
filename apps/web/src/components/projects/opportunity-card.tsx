/**
 * Projectile project card: optional "Opportunity ID" header with a copy
 * button, the project name over a purple rule, then label/value rows for the
 * project manager/client and engagement dates. Ported from
 * apps/portal/src/components/projects/opportunity-card.tsx — the source's
 * `selectable`/`selected`/`onSelectedChange` bulk-selection props (doc 17)
 * are dropped: this pass has no bulk-actions bar to drive them (see the
 * Projects page's own comment for what's deferred and why). The card links to
 * `/portal/project/:id`, matching this pass's `/portal` branch prefix — that
 * detail route isn't ported yet either (list-only this pass), so the link
 * 404s honestly at the *correct* forward-compatible path today, the same
 * "still 404s, but at the right path" call this file's history has made
 * before (see docs/MASTER_PROGRESS.md's second-pass entry, fix #1).
 */
import Link from 'next/link';
import { Avatar, AvatarFallback } from '@rocketcrm/ui';
import type { Project } from '@rocketcrm/sdk';
import { formatDate } from '@/lib/format';
import { CopyButton } from '@/components/shared/copy-button';

function FactRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 text-sm">
      <dt className="text-foreground/75">{label}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}

export function OpportunityCard({ project, manager }: { project: Project; manager?: string }) {
  const managerName = manager ?? project.client ?? null;

  return (
    <article className="flex h-full flex-col rounded-xl border bg-card p-4 shadow-sm transition-shadow hover:shadow-md">
      {project.code && (
        <div className="flex items-start justify-between gap-2 pb-1">
          <p className="text-sm">
            <span className="font-bold">Opportunity ID : </span>
            <span className="text-foreground/85">{project.code}</span>
          </p>
          <CopyButton text={project.code} label={`Copy opportunity id ${project.code}`} />
        </div>
      )}

      <Link
        href={`/portal/project/${encodeURIComponent(project.id)}`}
        className="text-sm font-bold leading-snug transition-colors hover:text-brand"
      >
        {project.name}
      </Link>
      <div className="mb-3 mt-2 border-b-2 border-brand-strong/60" aria-hidden="true" />

      <dl className="flex flex-col">
        <FactRow
          label="Project Manager"
          value={
            managerName ? (
              <span className="flex items-center justify-end gap-1.5">
                <Avatar className="size-6">
                  <AvatarFallback className="text-2xs">
                    {managerName
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part[0])
                      .join('')
                      .toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                {managerName}
              </span>
            ) : (
              '—'
            )
          }
        />
        <FactRow label="Eng. Start Date" value={project.startDate ? formatDate(project.startDate) : '—'} />
        <FactRow label="Eng. End Date" value={project.dueDate ? formatDate(project.dueDate) : '—'} />
      </dl>
    </article>
  );
}
