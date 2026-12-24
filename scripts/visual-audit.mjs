/**
 * Live visual + accessibility audit crawler.
 *
 * Walks every discoverable route in portal / admin / customer / marketing at
 * three viewports, capturing for each:
 *   - a full-page screenshot            -> docs/audit/shots/<app>/<slug>.<vp>.png
 *   - serious/critical axe violations
 *   - horizontal overflow (the classic responsive break)
 *   - console errors and failed network requests
 *   - whether the page actually rendered vs. fell into an error/empty state
 *
 * Results -> docs/audit/visual-audit.json
 *
 * Requires an already-running stack (see docker-compose.audit.yml). Routes come
 * from the filesystem manifest so the crawl cannot silently miss a page that
 * exists but is unlinked from the nav.
 *
 * Usage:
 *   node scripts/visual-audit.mjs [--apps portal,admin] [--viewports desktop]
 */
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { readdirSync, statSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const OUT = join(ROOT, 'docs', 'audit');
const SHOTS = join(OUT, 'shots');

const APP_URLS = {
  portal: process.env.PORTAL_URL ?? 'http://localhost:3110',
  admin: process.env.ADMIN_URL ?? 'http://localhost:3210',
  customer: process.env.CUSTOMER_URL ?? 'http://localhost:3400',
  marketing: process.env.MARKETING_URL ?? 'http://localhost:3300',
};

const CREDS = {
  tenant: process.env.DEMO_TENANT_SLUG ?? 'demo',
  email: process.env.DEMO_ADMIN_EMAIL ?? 'admin@rocketcrm.local',
  password: process.env.DEMO_ADMIN_PASSWORD ?? 'Admin!Passw0rd123',
};

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 834, height: 1194 },
  mobile: { width: 390, height: 844 },
};

const argv = process.argv.slice(2);
const argOf = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const APPS = argOf('apps', 'portal,admin,customer,marketing').split(',');
const VPS = argOf('viewports', 'desktop,tablet,mobile').split(',');
/**
 * Pause between pages. Crawling back-to-back trips the gateway's Redis rate
 * limiter, and the resulting 429s are an artefact of the crawl rather than a
 * property of the page — they drown out the real failed requests this is
 * looking for. Pacing keeps the signal meaningful without weakening the
 * product's own rate-limit configuration.
 */
const PAGE_DELAY_MS = Number(argOf('delay', '1100'));

/**
 * Route manifest straight from the app-router filesystem. Route groups
 * `(portal)` / `(admin)` / `(app)` are path-transparent and must be stripped;
 * `/api` handlers are not pages.
 */
function routesFor(app) {
  const base = join(ROOT, 'apps', app, 'src', 'app');
  const out = [];
  (function walk(dir) {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir)) {
      const full = join(dir, e);
      if (statSync(full).isDirectory()) {
        if (e === 'api') continue;
        walk(full);
      } else if (e === 'page.tsx') {
        const url =
          '/' +
          relative(base, dir)
            .split(/[\\/]/)
            .filter((s) => s && !/^\(.*\)$/.test(s))
            .join('/');
        out.push(url === '/' ? '/' : url);
      }
    }
  })(base);
  return [...new Set(out)].sort();
}

const slug = (app, route) =>
  `${app}${route.replace(/\//g, '_').replace(/[\[\]]/g, '') || '_root'}`.replace(/_+$/, '') ||
  `${app}_root`;

/**
 * Mirrors e2e/helpers/login.ts. Admin renders Workspace+Email+Password in one
 * step; portal and customer are email-first (Continue -> SSO resolve -> then
 * Workspace+Password). Fields are addressed by id because the password step
 * renders a second, read-only input also labelled "Email".
 */
async function login(page, baseURL) {
  try {
    // Inside the try: a transient navigation timeout here previously threw
    // uncaught and aborted the entire crawl partway through the first app.
    await page.goto(`${baseURL}/login`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    if (!/\/login/.test(page.url())) return true; // already authenticated
    const tenant = page.locator('#tenant');
    const email = page.locator('#email');
    await email.waitFor({ state: 'visible', timeout: 15_000 });

    if (await tenant.isVisible().catch(() => false)) {
      await tenant.fill(CREDS.tenant);
      await email.fill(CREDS.email);
      await page.locator('#password').fill(CREDS.password);
      await page.getByRole('button', { name: /sign in/i }).click();
    } else {
      await email.fill(CREDS.email);
      await page.getByRole('button', { name: /continue/i }).click();
      await tenant.waitFor({ state: 'visible', timeout: 20_000 });
      await tenant.fill(CREDS.tenant);
      await page.locator('#password').fill(CREDS.password);
      // Portal: "Sign in to continue"; customer: "Sign in".
      await page.getByRole('button', { name: /sign in/i }).click();
    }

    await page.waitForURL((u) => !/\/login/.test(u.toString()), { timeout: 25_000 });
    return true;
  } catch (err) {
    return `login failed: ${String(err).slice(0, 300)}`;
  }
}

/**
 * Dynamic segments need a real id. Rather than fabricate one (which would
 * exercise the not-found path and quietly pass), harvest a genuine href from
 * the corresponding list page and skip the route honestly if none exists.
 */
async function resolveDynamic(page, baseURL, route) {
  const listRoute = route.replace(/\/\[[^\]]+\].*$/, '');
  try {
    await page.goto(`${baseURL}${listRoute}`, { waitUntil: 'domcontentloaded', timeout: 20_000 });
    await page.waitForTimeout(1200);
    const prefix = listRoute === '/' ? '' : listRoute;
    const href = await page.evaluate((p) => {
      const links = [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href'));
      const re = new RegExp(`^${p}/[^/]+/?$`);
      return links.find((h) => h && re.test(h) && !/\/new$|\/create$/.test(h)) ?? null;
    }, prefix);
    return href;
  } catch {
    return null;
  }
}

async function auditPage(page, app, route, url, vp, results) {
  const consoleErrors = [];
  const failedRequests = [];
  const onConsole = (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
  };
  const onResponse = (r) => {
    if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url().slice(0, 200)}`);
  };
  page.on('console', onConsole);
  page.on('response', onResponse);

  const entry = {
    app, route, url, viewport: vp,
    status: 'ok', httpStatus: null, screenshot: null,
    overflowPx: 0, axeSerious: [], consoleErrors: [], failedRequests: [], notes: [],
  };

  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 35_000 });
    entry.httpStatus = resp ? resp.status() : null;
    // Let client components hydrate and first data land.
    await page.waitForTimeout(2200);

    const dir = join(SHOTS, app);
    mkdirSync(dir, { recursive: true });
    const shot = join(dir, `${slug(app, route)}.${vp}.png`);
    await page.screenshot({ path: shot, fullPage: true });
    entry.screenshot = relative(ROOT, shot).split('\\').join('/');

    // Horizontal overflow: the page body must never scroll sideways. 2px of
    // slack absorbs sub-pixel rounding without hiding a real break.
    entry.overflowPx = await page.evaluate(() => {
      const d = document.documentElement;
      return Math.max(0, d.scrollWidth - d.clientWidth);
    });

    // Did we actually land on the page, or bounce to login / an error screen?
    const body = (await page.locator('body').innerText().catch(() => '')) || '';
    if (/\/login/.test(page.url()) && route !== '/login') {
      entry.status = 'redirected-to-login';
    } else if (/Application error|Something went wrong|Internal Server Error|500\b/i.test(body)) {
      entry.status = 'error-state';
      entry.notes.push(body.split('\n').slice(0, 3).join(' | ').slice(0, 240));
    } else if (/^\s*404|This page could not be found/i.test(body)) {
      entry.status = 'not-found';
    }

    if (entry.status === 'ok') {
      const axe = await new AxeBuilder({ page }).analyze();
      entry.axeSerious = axe.violations
        .filter((v) => v.impact === 'serious' || v.impact === 'critical')
        .map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.length,
          // Selector + axe's own explanation per node. Without these a report
          // can say "6 contrast failures" but not which elements, which is not
          // actionable — the whole point is to be able to go fix them.
          details: v.nodes.slice(0, 6).map((n) => ({
            target: Array.isArray(n.target) ? n.target.join(' ') : String(n.target),
            html: (n.html ?? '').slice(0, 160),
            summary: (n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 240),
          })),
        }));
    }
  } catch (err) {
    entry.status = 'crawl-error';
    entry.notes.push(String(err).slice(0, 300));
  } finally {
    page.off('console', onConsole);
    page.off('response', onResponse);
  }

  entry.consoleErrors = [...new Set(consoleErrors)].slice(0, 10);
  entry.failedRequests = [...new Set(failedRequests)].slice(0, 15);
  results.push(entry);

  const flags = [
    entry.status !== 'ok' ? entry.status.toUpperCase() : '',
    entry.overflowPx > 2 ? `OVERFLOW+${entry.overflowPx}` : '',
    entry.axeSerious.length ? `A11Y×${entry.axeSerious.length}` : '',
    entry.failedRequests.length ? `HTTP-ERR×${entry.failedRequests.length}` : '',
  ].filter(Boolean).join(' ');
  console.log(`  ${vp.padEnd(7)} ${route.padEnd(42)} ${flags || 'clean'}`);
}

const results = [];
const browser = await chromium.launch();

for (const app of APPS) {
  const baseURL = APP_URLS[app];
  const routes = routesFor(app);
  console.log(`\n=== ${app} (${routes.length} routes) @ ${baseURL} ===`);

  for (const vp of VPS) {
   // One app/viewport pass failing must not lose the whole run's results.
   try {
    const ctx = await browser.newContext({ viewport: VIEWPORTS[vp], ignoreHTTPSErrors: true });
    const page = await ctx.newPage();

    let authed = true;
    if (app !== 'marketing') {
      // Retry. The gateway rate-limits auth routes (RATE_LIMIT_AUTH_LIMIT,
      // 20/60s by default) and Docker Desktop's Windows port proxy resets
      // connections under load, so a single attempt can fail transiently —
      // and when it does, every subsequent page in this pass silently
      // screenshots the login screen instead. That is worse than useless: it
      // looks like 50-odd successful captures. Back off past the rate-limit
      // window, then give up loudly.
      const backoffMs = [0, 15_000, 35_000, 65_000];
      let r;
      for (let attempt = 0; attempt < backoffMs.length; attempt += 1) {
        if (backoffMs[attempt] > 0) {
          console.log(`  ${vp}: login attempt ${attempt} failed, waiting ${backoffMs[attempt] / 1000}s…`);
          await page.waitForTimeout(backoffMs[attempt]);
        }
        r = await login(page, baseURL);
        if (r === true) break;
      }
      if (r !== true) {
        authed = false;
        console.log(`  !! ${app}/${vp}: LOGIN FAILED after ${backoffMs.length} attempts — this pass is unusable: ${r}`);
        results.push({ app, viewport: vp, route: '/login', status: 'login-failed', notes: [String(r)] });
        // Don't crawl on: every route would just re-screenshot the login page.
        // One honest failure beats 50 identical images that look like coverage.
        await ctx.close();
        continue;
      }
    }

    // Cache dynamic-id resolution per app+viewport so each list page is only
    // scraped once.
    const dynamicCache = new Map();

    for (const route of routes) {
      let url = `${baseURL}${route}`;
      if (route.includes('[')) {
        if (!authed) continue;
        if (!dynamicCache.has(route)) {
          dynamicCache.set(route, await resolveDynamic(page, baseURL, route));
        }
        const href = dynamicCache.get(route);
        if (!href) {
          results.push({
            app, route, viewport: vp, status: 'skipped-no-instance',
            notes: ['no real record link found on the list page; not fabricating an id'],
          });
          console.log(`  ${vp.padEnd(7)} ${route.padEnd(42)} SKIPPED (no instance)`);
          continue;
        }
        url = href.startsWith('http') ? href : `${baseURL}${href}`;
      }
      await auditPage(page, app, route, url, vp, results);
      if (PAGE_DELAY_MS > 0) await page.waitForTimeout(PAGE_DELAY_MS);
    }
    await ctx.close();
   } catch (err) {
     console.log(`  !! ${app}/${vp} pass aborted: ${String(err).slice(0, 200)}`);
     results.push({ app, viewport: vp, route: '(pass)', status: 'pass-aborted', notes: [String(err).slice(0, 300)] });
   }
  }
}

await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'visual-audit.json'), JSON.stringify(results, null, 2));

// ----------------------------- summary -------------------------------------
const total = results.length;
const byStatus = {};
for (const r of results) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
const overflow = results.filter((r) => (r.overflowPx ?? 0) > 2);
const a11y = results.filter((r) => (r.axeSerious ?? []).length);
const httpErr = results.filter((r) => (r.failedRequests ?? []).length);

console.log(`\n================ SUMMARY ================`);
console.log(`page-viewport combinations: ${total}`);
console.log(`status: ${Object.entries(byStatus).map(([k, v]) => `${k}=${v}`).join('  ')}`);
console.log(`horizontal overflow: ${overflow.length}`);
for (const r of overflow.slice(0, 20)) console.log(`  ${r.app}${r.route} [${r.viewport}] +${r.overflowPx}px`);
console.log(`pages with serious/critical a11y: ${a11y.length}`);
const a11yByRule = {};
for (const r of a11y) for (const v of r.axeSerious) a11yByRule[v.id] = (a11yByRule[v.id] ?? 0) + 1;
for (const [id, n] of Object.entries(a11yByRule).sort((a, b) => b[1] - a[1])) console.log(`  ${id}: ${n}`);
console.log(`pages with failed requests: ${httpErr.length}`);
console.log(`\nwrote docs/audit/visual-audit.json + screenshots under docs/audit/shots/`);
