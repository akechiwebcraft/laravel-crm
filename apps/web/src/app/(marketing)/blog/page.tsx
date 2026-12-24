import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, BookOpen } from 'lucide-react';
import { Container, SectionHeading, Card } from '@/components/site/primitives';
import { getArticles } from '@/lib/marketing/api';
import { formatDate } from '@/lib/marketing/format';

export const metadata: Metadata = {
  title: 'Blog',
  description: 'Product updates, guides and resources from the AKechi CRM team.',
};

export const revalidate = 60;

export default async function BlogPage() {
  const articles = await getArticles();

  return (
    <>
      <section className="bg-spotlight">
        <Container className="flex flex-col items-center gap-5 py-20 text-center">
          <SectionHeading
            as="h1"
            eyebrow="Blog & resources"
            title="Guides, updates and ideas"
            description="Practical reads on getting the most out of AKechi CRM and running a modern customer operation."
          />
        </Container>
      </section>

      <Container className="py-12">
        {articles.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border-hairline bg-[var(--color-surface)] py-16 text-center">
            <span className="flex size-12 items-center justify-center rounded-full bg-[var(--color-surface-2)] text-[var(--color-fg-muted)]">
              <BookOpen className="size-6" />
            </span>
            <h3 className="text-lg font-semibold">No posts yet</h3>
            <p className="max-w-sm text-sm text-[var(--color-fg-muted)]">
              We&apos;re busy writing. Check back soon for guides and product updates.
            </p>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {articles.map((a) => (
              <Link key={a.id} href={`/blog/${encodeURIComponent(a.slug)}`} className="group">
                <Card className="flex h-full flex-col gap-3 transition-colors group-hover:border-[var(--color-brand)]/50">
                  {a.category?.name && (
                    <span className="text-xs font-medium uppercase tracking-wide text-[var(--color-brand-400)]">
                      {a.category.name}
                    </span>
                  )}
                  <h3 className="text-lg font-semibold">{a.title}</h3>
                  <p className="line-clamp-3 text-sm text-[var(--color-fg-muted)]">{a.summary ?? ''}</p>
                  <div className="mt-auto flex items-center justify-between pt-2 text-xs text-[var(--color-fg-subtle)]">
                    <span>{formatDate(a.publishedAt) || 'Draft'}</span>
                    <span className="inline-flex items-center gap-1 text-[var(--color-brand-400)]">
                      Read <ArrowRight className="size-3.5" />
                    </span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Container>
    </>
  );
}
