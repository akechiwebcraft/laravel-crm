import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import createBundleAnalyzer from '@next/bundle-analyzer';

const here = dirname(fileURLToPath(import.meta.url));
// `ANALYZE=true npx next build` emits an interactive treemap under .next/analyze/.
const withBundleAnalyzer = createBundleAnalyzer({ enabled: process.env.ANALYZE === 'true' });
// NOTE (collapse plan Phase 3): next-intl's withNextIntl plugin is deliberately
// NOT wired in yet. It requires src/i18n/request.ts, which itself needs
// getSdk()/facet-cache/message catalogs — real dependencies of the portal/
// admin/app branches that don't exist until Phase 3 ports them. Marketing
// (the only branch live so far) never used next-intl. Re-add
// `import createNextIntlPlugin from 'next-intl/plugin'` and wrap the export
// below once src/i18n/request.ts lands.

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  /**
   * Empty by default — production serves this app at its own origin
   * (`crm.akechiwebcraft.com`), where a path prefix would be wrong. Same
   * arrangement akechi-lms uses for `lms.akechiwebcraft.com`.
   *
   * It stays configurable because the app is ALSO reachable the old way, at
   * `akechiwebcraft.com/akechi-crm`, via a Next.js Multi-Zones rewrite in the
   * root akechi-webcraft project (its next.config.ts) that proxies
   * `/akechi-crm/*` here. A proxied zone must emit every route and asset
   * already under the prefix, or the rewrite would have to rewrite paths too
   * instead of just proxying — so that setup sets
   * `NEXT_PUBLIC_BASE_PATH=/akechi-crm` and this picks it up.
   *
   * `NEXT_PUBLIC_` because `src/lib/api-client.ts` reads the same variable for
   * its `baseURL`, and client-side `fetch()`/`window.location` paths are NOT
   * prefixed automatically the way `<Link>`/`useRouter()` are. One variable, so
   * the two can never disagree — a mismatch there is a 404 on every API call
   * the browser makes.
   */
  ...(process.env.NEXT_PUBLIC_BASE_PATH
    ? {
        basePath: process.env.NEXT_PUBLIC_BASE_PATH,
        assetPrefix: process.env.NEXT_PUBLIC_BASE_PATH,
      }
    : {}),
  // Emit a self-contained server bundle — this is also what Vercel's build
  // picks up natively for its own serverless output, no extra config needed.
  output: 'standalone',
  // This app lives in an Nx/npm-workspaces monorepo with a single root
  // lockfile; pin the workspace root so Next doesn't try to infer it.
  turbopack: { root: resolve(here, '..', '..') },
  outputFileTracingRoot: resolve(here, '..', '..'),
  // Transpile the shared packages that ship as TS source (not built JS).
  transpilePackages: ['@rocketcrm/ui', '@rocketcrm/sdk', '@rocketcrm/common', 'lucide-react'],
  // Prisma's generated client does its own dynamic `fs`/`path` resolution to
  // locate its query engine binary. Marking it external is the documented
  // Next.js + Prisma fix for correct serverless bundling (require() at
  // runtime instead of getting bundled in) — but it does NOT silence
  // Turbopack's "unexpected file in NFT list" build-time warning, which
  // comes from a separate file-trace pass, not the bundler. That warning is
  // expected, harmless, and route-agnostic (confirmed by removing/re-adding
  // routes and watching it just point at a different one each time) — Vercel
  // has native Prisma support that includes the query-engine binary
  // correctly regardless. Left in place for the real bundling benefit.
  serverExternalPackages: ['@prisma/client', '@rocketcrm/db'],
  /**
   * Kept, but it does NOT fix the Prisma engine — read this before relying on it.
   *
   * `next build` defaults to Turbopack in Next 16, and a Turbopack build returns
   * `buildTraceContext: undefined`. The include/exclude pass in
   * `next/dist/build/collect-build-traces.js` iterates that context's entry map,
   * so under the default builder every glob below is silently a no-op — no
   * warning, no error, just nothing. These globs only take effect under
   * `next build --webpack`.
   *
   * It is also not needed for the engine: file tracing already ships
   * `packages/db/generated/prisma/*.node` on its own (confirmed in the emitted
   * `.nft.json`). What broke production was the bundled client looking for it in
   * the wrong directories — fixed at runtime in `packages/db/src/engine-path.ts`.
   *
   * Left in place as a correct, harmless belt for a future webpack build.
   */
  outputFileTracingIncludes: {
    '/**': ['../../packages/db/generated/prisma/*.node'],
  },
  experimental: {
    optimizePackageImports: ['@rocketcrm/ui', 'lucide-react'],
  },
  poweredByHeader: false,
  typescript: { ignoreBuildErrors: false },
};

export default withBundleAnalyzer(nextConfig);
