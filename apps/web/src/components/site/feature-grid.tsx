import { FEATURES } from '@/lib/marketing/content';
import { Card } from './primitives';

export function FeatureGrid() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {FEATURES.map((f) => (
        <Card key={f.title} className="flex flex-col gap-3 transition-colors hover:border-[var(--color-brand)]/50">
          <span className="flex size-11 items-center justify-center rounded-xl bg-[var(--color-surface-2)] text-[var(--color-brand-400)]">
            <f.icon className="size-5.5" />
          </span>
          <h3 className="text-lg font-semibold">{f.title}</h3>
          <p className="text-sm text-[var(--color-fg-muted)]">{f.description}</p>
        </Card>
      ))}
    </div>
  );
}
