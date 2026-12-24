import type { Metadata, Viewport } from 'next';
import { publicConfig } from '@/lib/marketing/config';
import { SiteHeader } from '@/components/site/header';
import { SiteFooter } from '@/components/site/footer';
import './marketing.css';

/**
 * Public site branch — no auth, no next-intl (marketing has never carried a
 * locale switcher; see collapse plan Phase 1). Nested one level under the
 * universal root layout (src/app/layout.tsx), which owns <html>/<body>.
 */
export const metadata: Metadata = {
  applicationName: publicConfig.appName,
  metadataBase: new URL(publicConfig.appUrl),
  title: {
    default: `${publicConfig.appName} — The modern multi-tenant CRM platform`,
    template: `%s · ${publicConfig.appName}`,
  },
  description:
    'AKechi CRM is the multi-tenant CRM platform for teams that move fast — leads, projects, billing and more, on one modern stack.',
  openGraph: {
    type: 'website',
    siteName: publicConfig.appName,
    title: `${publicConfig.appName} — The modern multi-tenant CRM platform`,
    description: 'Leads, projects, billing and more, on one modern stack.',
  },
  twitter: { card: 'summary_large_image' },
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#07070b',
  width: 'device-width',
  initialScale: 1,
};

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteHeader />
      <main>{children}</main>
      <SiteFooter />
    </>
  );
}
