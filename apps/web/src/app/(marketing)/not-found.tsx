import Link from 'next/link';
import { Container, SectionHeading } from '@/components/site/primitives';

/**
 * 404 for the public site. Without this file Next.js serves its unstyled
 * built-in not-found page, which drops the header/footer chrome and looks
 * nothing like the rest of the marketing site — on the surface most likely to
 * be hit by a stale inbound link or a mistyped URL.
 */
export default function NotFound() {
  return (
    <section className="bg-spotlight">
      <Container className="flex flex-col items-center gap-8 py-24 text-center">
        <p className="text-sm font-medium tracking-widest text-[var(--color-brand-400)]">404</p>
        <SectionHeading
          as="h1"
          title="We couldn&apos;t find that page"
          description="The link may be out of date, or the page may have moved. Here are a few good places to pick things back up."
        />
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--color-brand)] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--color-brand-600)]"
          >
            Back to home
          </Link>
          <Link
            href="/features"
            className="inline-flex items-center justify-center gap-2 rounded-full border-hairline bg-[var(--color-surface)] px-6 py-3 text-sm font-medium text-[var(--color-fg-muted)] transition-colors hover:text-[var(--color-fg)]"
          >
            Explore features
          </Link>
          <Link
            href="/contact"
            className="inline-flex items-center justify-center gap-2 rounded-full border-hairline bg-[var(--color-surface)] px-6 py-3 text-sm font-medium text-[var(--color-fg-muted)] transition-colors hover:text-[var(--color-fg)]"
          >
            Talk to us
          </Link>
        </div>
      </Container>
    </section>
  );
}
