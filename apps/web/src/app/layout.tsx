import type { Metadata } from 'next';

/**
 * Universal root layout — the single <html>/<body> shell Next.js requires.
 * Everything branch-specific (marketing's plain chrome vs. portal/admin/app's
 * next-intl + design-system shell) lives in each branch's own nested layout
 * (src/app/(marketing)/layout.tsx, src/app/portal/layout.tsx, etc.), not here.
 * Do not import branch-specific CSS or providers at this level.
 */
export const metadata: Metadata = {
  applicationName: 'AKechi CRM',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
