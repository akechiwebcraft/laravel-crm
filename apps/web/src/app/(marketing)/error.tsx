'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Container, SectionHeading } from '@/components/site/primitives';

/**
 * Route-level error boundary for the public site.
 *
 * The marketing pages render live data (pricing plans, blog posts) fetched
 * through this app's BFF routes, so a backend outage throws during render.
 * With no boundary here, Next.js falls back to its built-in error screen —
 * unstyled, chrome-less, and on the most public surface the product has.
 *
 * `reset()` re-renders the segment, which is a genuine recovery path for the
 * transient upstream failures this most often represents.
 */
export default function MarketingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surfaced to the server logs / telemetry pipeline via the digest.
    console.error('marketing.render_error', { message: error.message, digest: error.digest });
  }, [error]);

  return (
    <section className="bg-spotlight">
      <Container className="flex flex-col items-center gap-8 py-24 text-center">
        <SectionHeading
          as="h1"
          eyebrow="Something went wrong"
          title="We hit a problem loading this page"
          description="This is usually temporary. Try again in a moment — if it keeps happening, get in touch and we'll take a look."
        />
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--color-brand)] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--color-brand-600)]"
          >
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-full border-hairline bg-[var(--color-surface)] px-6 py-3 text-sm font-medium text-[var(--color-fg-muted)] transition-colors hover:text-[var(--color-fg)]"
          >
            Back to home
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center justify-center gap-2 rounded-full border-hairline bg-[var(--color-surface)] px-6 py-3 text-sm font-medium text-[var(--color-fg-muted)] transition-colors hover:text-[var(--color-fg)]"
          >
            Contact support
          </Link>
        </div>
        {error.digest ? (
          <p className="text-xs text-[var(--color-fg-muted)]">Reference: {error.digest}</p>
        ) : null}
      </Container>
    </section>
  );
}
