import Link from 'next/link';
import { Rocket } from 'lucide-react';
import { Container, Button } from './primitives';
import { publicConfig } from '@/lib/marketing/config';

const NAV = [
  { href: '/features', label: 'Features' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/blog', label: 'Blog' },
  { href: '/about', label: 'About' },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 border-b border-[var(--color-border)] bg-[color-mix(in_oklab,var(--color-bg)_80%,transparent)] backdrop-blur">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-[var(--color-brand)] text-white">
            <Rocket className="size-4.5" />
          </span>
          <span>{publicConfig.appName}</span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm text-[var(--color-fg-muted)] md:flex">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="transition-colors hover:text-[var(--color-fg)]">
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button href="/portal/login" variant="ghost" className="hidden sm:inline-flex">
            Sign in
          </Button>
          <Button href="/contact" variant="primary">
            Get a demo
          </Button>
        </div>
      </Container>
    </header>
  );
}
