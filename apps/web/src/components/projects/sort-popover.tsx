'use client';

/**
 * The funnel icon beside the segmented control — a popover with the list sort
 * options. Writes `?sort` and resets `page`. Ported verbatim from
 * apps/portal/src/components/projects/sort-popover.tsx.
 */
import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Filter as Funnel } from 'lucide-react';
import { Button, Popover, PopoverContent, PopoverTrigger, cn } from '@rocketcrm/ui';

const SORTS = [
  { value: '-updatedAt', label: 'Recently updated' },
  { value: 'name', label: 'Name A–Z' },
  { value: '-name', label: 'Name Z–A' },
  { value: '-createdAt', label: 'Newest first' },
  { value: 'dueDate', label: 'Due soonest' },
];

export function SortPopover() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = searchParams.get('sort') ?? '-updatedAt';
  const [open, setOpen] = React.useState(false);

  const apply = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value === '-updatedAt') params.delete('sort');
    else params.set('sort', value);
    params.delete('page');
    router.replace(`${pathname}?${params.toString()}`);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" className="size-10 rounded-lg" aria-label="Sort projects">
          <Funnel className="size-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-52 p-1.5">
        <p className="px-2 pb-1 pt-0.5 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
          Sort by
        </p>
        {SORTS.map((sort) => (
          <button
            key={sort.value}
            type="button"
            onClick={() => apply(sort.value)}
            className={cn(
              'flex w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted',
              sort.value === current && 'bg-accent font-medium text-accent-foreground',
            )}
          >
            {sort.label}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}
