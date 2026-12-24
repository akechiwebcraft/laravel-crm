import Link from 'next/link';
import { Rocket } from 'lucide-react';
import { Container } from './primitives';
import { publicConfig } from '@/lib/marketing/config';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { href: '/features', label: 'Features' },
      { href: '/pricing', label: 'Pricing' },
      { href: '/blog', label: 'Blog' },
    ],
  },
  {
    title: 'Company',
    links: [
      { href: '/about', label: 'About' },
      { href: '/contact', label: 'Contact' },
    ],
  },
  {
    title: 'Get started',
    links: [
      { href: '/portal/login', label: 'Sign in' },
      { href: '/contact', label: 'Request a demo' },
    ],
  },
];

// Computed at module load (not during render) to keep the component pure.
const YEAR = new Date().getFullYear();

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-[var(--color-border)] bg-[var(--color-bg-soft)]">
      <Container className="grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-3">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="flex size-8 items-center justify-center rounded-lg bg-[var(--color-brand)] text-white">
              <Rocket className="size-4.5" />
            </span>
            <span>{publicConfig.appName}</span>
          </Link>
          <p className="max-w-xs text-sm text-[var(--color-fg-subtle)]">
            The multi-tenant CRM platform for teams that move fast.
          </p>
        </div>

        {COLUMNS.map((col) => (
          <div key={col.title} className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-[var(--color-fg)]">{col.title}</h3>
            <ul className="flex flex-col gap-2 text-sm text-[var(--color-fg-muted)]">
              {col.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="transition-colors hover:text-[var(--color-fg)]">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Container>
      <Container className="flex flex-col items-center justify-between gap-2 border-t border-[var(--color-border)] py-6 text-xs text-[var(--color-fg-subtle)] sm:flex-row">
        <span>
          © {YEAR} {publicConfig.appName}. All rights reserved.
        </span>
        <span>Built on a modern platform.</span>
      </Container>
    </footer>
  );
}
