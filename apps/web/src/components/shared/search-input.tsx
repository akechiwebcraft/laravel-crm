'use client';

/**
 * URL-driven search box in the Projectile style — a roomy rounded field with
 * the magnifier on the right. Debounced: typing updates the given search param
 * (and resets `page`) via router.replace, so server components re-filter.
 * Ported verbatim from apps/portal/src/components/shared/search-input.tsx.
 */
import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { Input, cn } from '@rocketcrm/ui';

export function SearchInput({
  placeholder = 'Search',
  param = 'q',
  className,
}: {
  placeholder?: string;
  param?: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const initial = searchParams.get(param) ?? '';
  const [value, setValue] = React.useState(initial);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const apply = (next: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      const params = new URLSearchParams(searchParams.toString());
      if (next) params.set(param, next);
      else params.delete(param);
      params.delete('page');
      router.replace(`${pathname}?${params.toString()}`);
    }, 300);
  };

  return (
    <div className={cn('relative w-full max-w-sm', className)}>
      <Input
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          apply(event.target.value);
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-10 rounded-lg bg-card pr-9"
      />
      <Search
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
    </div>
  );
}
