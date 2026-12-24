/** Standalone marketing UI primitives (server-safe, no client state). */
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

export function Container({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`mx-auto w-full max-w-6xl px-5 sm:px-8 ${className}`}>{children}</div>;
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full border-hairline bg-[var(--color-surface)] px-3 py-1 text-xs font-medium text-[var(--color-fg-muted)]">
      {children}
    </span>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'center',
  as: Heading = 'h2',
}: {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  align?: 'center' | 'left';
  /**
   * Heading level to render. Defaults to `h2` because most uses are a section
   * heading *within* a page. Pages whose main heading is a SectionHeading must
   * pass `as="h1"`: the level was previously hardcoded to h2, which left
   * /about, /blog, /contact, /features and /pricing with no h1 at all — an SEO
   * and screen-reader-navigation gap on the public site.
   */
  as?: 'h1' | 'h2' | 'h3';
}) {
  return (
    <div className={`flex flex-col gap-4 ${align === 'center' ? 'items-center text-center' : 'items-start text-left'}`}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <Heading className="max-w-2xl text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
        {title}
      </Heading>
      {description && <p className="max-w-2xl text-pretty text-base text-[var(--color-fg-muted)]">{description}</p>}
    </div>
  );
}

type ButtonProps = {
  href: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'md' | 'lg';
  children: ReactNode;
} & Omit<ComponentProps<typeof Link>, 'href' | 'children'>;

export function Button({ href, variant = 'primary', size = 'md', children, className = '', ...rest }: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-full font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-400)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]';
  const sizes = size === 'lg' ? 'px-6 py-3 text-base' : 'px-5 py-2.5 text-sm';
  const variants = {
    primary: 'bg-[var(--color-brand)] text-white hover:bg-[var(--color-brand-600)] shadow-[var(--shadow-glow)]',
    secondary: 'border-hairline bg-[var(--color-surface)] text-[var(--color-fg)] hover:bg-[var(--color-surface-2)]',
    ghost: 'text-[var(--color-fg-muted)] hover:text-[var(--color-fg)]',
  } as const;
  const external = href.startsWith('http');
  if (external) {
    return (
      <a href={href} className={`${base} ${sizes} ${variants[variant]} ${className}`}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={`${base} ${sizes} ${variants[variant]} ${className}`} {...rest}>
      {children}
    </Link>
  );
}

export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-2xl border-hairline bg-[var(--color-surface)] p-6 ${className}`}>{children}</div>
  );
}
