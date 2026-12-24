import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Container, Button } from '@/components/site/primitives';
import { Markdown } from '@/components/site/markdown';
import { getArticleBySlug } from '@/lib/marketing/api';
import { formatDate } from '@/lib/marketing/format';

export const revalidate = 60;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);
  if (!article) return { title: 'Article not found' };
  return {
    title: article.title,
    description: article.summary ?? undefined,
    openGraph: { title: article.title, description: article.summary ?? undefined, type: 'article' },
  };
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);
  if (!article) notFound();

  return (
    <article className="bg-spotlight">
      <Container className="max-w-3xl py-16">
        <Link
          href="/blog"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--color-fg-muted)] transition-colors hover:text-[var(--color-fg)]"
        >
          <ArrowLeft className="size-4" /> Back to blog
        </Link>

        <div className="mt-8 flex flex-col gap-3">
          {article.category?.name && (
            <span className="text-xs font-medium uppercase tracking-wide text-[var(--color-brand-400)]">
              {article.category.name}
            </span>
          )}
          <h1 className="text-balance text-4xl font-semibold tracking-tight">{article.title}</h1>
          {article.summary && <p className="text-lg text-[var(--color-fg-muted)]">{article.summary}</p>}
          <div className="flex items-center gap-3 text-sm text-[var(--color-fg-subtle)]">
            {article.authorName && <span>{article.authorName}</span>}
            {article.authorName && article.publishedAt && <span>·</span>}
            {article.publishedAt && <span>{formatDate(article.publishedAt)}</span>}
          </div>
        </div>

        <div className="mt-10 border-t border-[var(--color-border)] pt-8">
          <Markdown source={article.body} />
        </div>

        <div className="mt-12 flex flex-col items-center gap-4 rounded-2xl border-hairline bg-[var(--color-surface)] p-8 text-center">
          <h2 className="text-xl font-semibold">See AKechi CRM in action</h2>
          <Button href="/contact">Request a demo</Button>
        </div>
      </Container>
    </article>
  );
}
