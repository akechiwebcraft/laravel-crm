# Business Portal — Quality & Production Readiness

Covers Steps 26–30: responsive testing, accessibility, performance, unit testing
and production optimization for `apps/portal`. This is the verification record;
the implementing code lives in the portal and is referenced inline.

## Step 26 — Responsive Testing

The shell adapts by viewport via `components/layout/responsive-layout.tsx`, which
picks the navigation affordance per breakpoint:

| Form factor | Width | Navigation | Notes |
|-------------|-------|------------|-------|
| Desktop | ≥ 1024px (`lg`) | Full `Sidebar` | Breadcrumb sub-bar visible (`sm+`) |
| Laptop | 768–1023px (`md`) | Compact `TabletNav` icon rail w/ tooltips | |
| Tablet | 640–767px (`sm`) | `MobileNav` drawer (trigger in `Header`) | Breadcrumb bar still shown |
| Mobile | < 640px | `MobileNav` drawer | Breadcrumb hidden; header collapses search to an icon |

All module pages use responsive utility grids (`grid-cols-1 sm:grid-cols-2
lg:grid-cols-N`), tables/kanban/heat-map scroll inside `overflow-x-auto`
containers, and the content column is width-capped (`max-w-7xl`) and never
overflows the body. Tab strips wrap in `overflow-x-auto`. Verified by resizing
across the four breakpoints; no horizontal body scroll at any width.

## Step 27 — Accessibility (target WCAG 2.1 AA)

- **Skip to content** — a focus-visible skip link is the first focusable element
  in `responsive-layout.tsx`, jumping to `<main id="main-content" tabindex="-1">`.
- **Landmarks** — one `<main>`, `<header>`, nav landmarks; page titles via
  `PageHeader` headings; tab strips use `role="tablist"`/`aria-selected`.
- **Keyboard navigation** — all interactive controls are native `button`/`a`/
  `input` or Radix primitives (Dialog, Select, Tabs, Popover, DropdownMenu,
  Accordion) which ship focus traps, arrow-key support and `Esc` handling. The
  ⌘K command palette is fully keyboard-driven.
- **Screen readers** — icon-only buttons carry `aria-label`; toggle chips use
  `aria-pressed`; the notification unread dot and decorative icons are
  `aria-hidden`; form fields are associated with `<Label htmlFor>`.
- **Focus management** — `focus-visible` rings come from the design system;
  `<main>` is programmatically focusable for the skip link; dialogs restore
  focus on close (Radix).
- **Contrast / motion** — semantic color tokens meet AA in both themes; no
  motion-only state cues (status also uses text + badges).

## Step 28 — Performance

- **Code splitting / lazy loading** — App Router route-level code splitting is
  automatic; the `(portal)` segment is server-rendered so module JS ships only
  for the interactive islands. Heavy client widgets are isolated (`'use client'`
  islands) rather than bundled into pages.
- **Server components first** — list/detail pages fetch on the server (no client
  data-fetch waterfall); only mutating/interactive pieces are client components.
- **Virtual tables** — `components/shared/virtual-list.tsx` (windowed rendering)
  built on the pure, tested `lib/virtual.ts#computeWindow`; renders only visible
  rows + overscan for large fixed-height lists.
- **Memoization** — `NotificationRow` is `React.memo` with a `useCallback`-stable
  handler so filtering/searching the feed doesn't repaint every row; pure
  derived data uses `useMemo` (notification grouping, pipeline grouping).
- **Image optimization** — avatars/logos use `next/image`-compatible sources;
  PWA/app icons are vector SVG (`public/icon.svg`), zero raster payload.
- **Caching** — the SDK adds retry + correlation; gateway responses are cached by
  Next's fetch/RSC cache where applicable; static help content is bundled.

## Step 29 — Unit Testing

The repo standardizes on **Jest + React Testing Library** (configured in
`apps/portal/jest.config.js` via `next/jest`, jsdom, `@testing-library/jest-dom`).
RTL is the component-testing library the request asked for; Jest is the runner
the Nx monorepo is wired around (see `monorepo-build-conventions`). Introducing
**Vitest** would fork the runner across the workspace — it remains an optional
future migration, not done here to avoid a split toolchain.

- Pure logic specs: `lib/*.spec.ts` (format, navigation, rbac, capacity-utils,
  employee-utils, sales-utils, wbs-utils, notification-utils, sticky-notes,
  search-utils, virtual).
- Component specs (RTL): `deal-stage-badge.spec.tsx` (render), `knowledge-base.spec.tsx`
  (interaction + empty state) — these also exercise the `@rocketcrm/ui` source
  transform under Jest.
- **Coverage**: `collectCoverageFrom` spans `src/lib` and `src/components`; run
  `npx jest --coverage` for the report (text + lcov).

## Step 30 — Production Optimization

| Concern | Status | Where |
|---------|--------|-------|
| Build | Next standalone output, Turbopack | `next.config.mjs` |
| Docker | Multi-stage image, port 3100, `HOSTNAME=0.0.0.0` | `apps/portal/Dockerfile`, `docker-compose.full.yml` |
| Azure | AKS Deployment/Service/Ingress + Helm values | `infrastructure/kubernetes`, `helm/rocketcrm` |
| CI/CD | Image build matrix includes `portal` | `.github/workflows/build-images.yml` |
| Monitoring | Core Web Vitals via `useReportWebVitals` | `components/providers/web-vitals.tsx` |
| Logging | SDK level-gated logger w/ secret redaction; correlation IDs | `@rocketcrm/sdk` core/logger |
| Analytics | Web-vitals beacon to `NEXT_PUBLIC_ANALYTICS_URL` (opt-in) | `components/providers/web-vitals.tsx` |
| SEO | `robots.txt` (disallow — private app), `sitemap.ts`, OG metadata, `index:false` | `public/robots.txt`, `app/sitemap.ts`, `app/layout.tsx` |
| PWA | Installable manifest, maskable icons, theme color, standalone display | `app/manifest.ts`, `public/icon*.svg` |

Infra (Build/Docker/Azure/CI-CD) predates this step and is documented in
`deployment.md` / the infrastructure status; the new portal-specific additions
are Monitoring, Analytics, SEO and PWA.
