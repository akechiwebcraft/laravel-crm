/**
 * Static inventory generator for the production-readiness audit.
 *
 * Emits three machine-checked inventories to docs/audit/:
 *   - components.json  : every @rocketcrm/ui component + story/spec/usage coverage
 *   - overlays.json    : every modal/dialog/drawer/popover/tooltip/menu usage site
 *   - api.json         : every service controller route, SDK method, and BFF route
 *
 * Deliberately regex-based rather than AST-based: the goal is an auditable
 * census with obvious failure modes, not a compiler. Every count it reports is
 * traceable back to a file:line, so a wrong number is falsifiable rather than
 * quietly authoritative. Where a regex cannot be sure, it records the raw match
 * instead of guessing.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, basename, extname } from 'node:path';

const ROOT = process.cwd();
const OUT_DIR = join(ROOT, 'docs', 'audit');

/** Recursively collect files under `dir` matching `exts`, skipping noise dirs. */
function walk(dir, exts = ['.ts', '.tsx'], acc = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir)) {
    if (['node_modules', '.next', 'dist', 'generated', '.turbo', 'coverage'].includes(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, exts, acc);
    else if (exts.includes(extname(full))) acc.push(full);
  }
  return acc;
}

const rel = (f) => relative(ROOT, f).split('\\').join('/');

// ---------------------------------------------------------------------------
// 1. Component inventory
// ---------------------------------------------------------------------------
function componentInventory() {
  const uiDir = join(ROOT, 'packages', 'ui', 'src', 'components');
  const files = walk(uiDir).filter(
    (f) => !f.endsWith('.stories.tsx') && !f.includes('.spec.'),
  );

  // Every consumer file, so we can count real usage sites per component.
  const consumerFiles = [
    ...walk(join(ROOT, 'apps')),
    ...walk(join(ROOT, 'packages', 'ui', 'src')),
  ];
  const consumerText = consumerFiles.map((f) => ({ file: f, text: readFileSync(f, 'utf8') }));

  const components = [];
  for (const file of files) {
    const src = readFileSync(file, 'utf8');
    const name = basename(file, extname(file));
    const layer = file.includes(`${'components'}${'/'}patterns`) || file.includes('\\patterns\\') ? 'pattern' : 'primitive';

    // Exported React symbols. Two shapes must both be handled: inline
    // `export function Foo` / `export const Foo`, and the shadcn convention of
    // declaring locally then re-exporting via a trailing `export { Foo, Bar }`.
    // Parsing only the first shape reports primitives like Button/Card/Dialog
    // as having zero exports, and therefore as unused — which is plainly false.
    const inlineExports = [
      ...src.matchAll(/export\s+(?:default\s+)?(?:function|const)\s+([A-Z][A-Za-z0-9_]*)/g),
    ].map((m) => m[1]);
    const blockExports = [...src.matchAll(/export\s*\{([^}]*)\}/g)].flatMap((m) =>
      m[1]
        .split(',')
        .map((s) => s.replace(/\bas\b[\s\S]*/, '').trim())
        .filter((s) => /^[A-Z][A-Za-z0-9_]*$/.test(s)),
    );
    const exported = [...new Set([...inlineExports, ...blockExports])];

    // Prop type members, from the component's own Props interface/type.
    const propsBlock = src.match(
      /(?:interface|type)\s+[A-Za-z0-9_]*Props[^{]*\{([\s\S]*?)\n\}/,
    );
    const props = propsBlock
      ? [...propsBlock[1].matchAll(/^\s*(?:\/\*\*[\s\S]*?\*\/\s*)?([a-zA-Z_][\w]*)\??\s*:/gm)].map(
          (m) => m[1],
        )
      : [];

    // `variant`/`size` unions, the usual CVA-style axes.
    const variants = [
      ...src.matchAll(/\b(variant|size|density|tone|intent)\??\s*:\s*([^;\n]+)/g),
    ]
      .map((m) => `${m[1]}: ${m[2].trim().slice(0, 120)}`)
      .slice(0, 6);

    const storyFile = file.replace(/\.tsx?$/, '.stories.tsx');
    const specCandidates = [
      file.replace(/\.tsx?$/, '.spec.tsx'),
      file.replace(/\.tsx?$/, '.spec.ts'),
    ];

    const usedBy = new Set();
    for (const sym of exported) {
      if (!/^[A-Z]/.test(sym)) continue;
      const re = new RegExp(`<${sym}[\\s/>]|\\b${sym}\\b\\s*\\(`);
      for (const c of consumerText) {
        if (c.file === file) continue;
        if (re.test(c.text)) usedBy.add(rel(c.file));
      }
    }

    components.push({
      name,
      layer,
      file: rel(file),
      exports: exported,
      props,
      variants,
      hasStory: existsSync(storyFile),
      hasSpec: specCandidates.some((p) => existsSync(p)),
      usageCount: usedBy.size,
      usedBy: [...usedBy].sort().slice(0, 40),
    });
  }
  return components.sort((a, b) => a.layer.localeCompare(b.layer) || a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------------------
// 2. Overlay inventory (modals, drawers, popovers, menus, toasts)
// ---------------------------------------------------------------------------
const OVERLAY_TAGS = [
  'Dialog', 'AlertDialog', 'Sheet', 'Drawer', 'Popover', 'Tooltip',
  'DropdownMenu', 'ContextMenu', 'Command', 'CommandDialog', 'Toaster', 'Sonner',
];

function overlayInventory() {
  const files = walk(join(ROOT, 'apps')).concat(walk(join(ROOT, 'packages', 'ui', 'src')));
  const sites = [];
  for (const file of files) {
    if (file.includes('.spec.') || file.includes('.stories.')) continue;
    const src = readFileSync(file, 'utf8');
    const lines = src.split('\n');
    for (const tag of OVERLAY_TAGS) {
      const re = new RegExp(`<${tag}(?![A-Za-z])`, 'g');
      lines.forEach((line, i) => {
        if (re.test(line)) {
          sites.push({ overlay: tag, file: rel(file), line: i + 1, snippet: line.trim().slice(0, 140) });
        }
        re.lastIndex = 0;
      });
    }
  }
  return sites;
}

// ---------------------------------------------------------------------------
// 3. API inventory
// ---------------------------------------------------------------------------
const HTTP_DECORATORS = ['Get', 'Post', 'Put', 'Patch', 'Delete'];

function apiInventory() {
  // --- service controller routes ---
  const routes = [];
  for (const svcDir of readdirSync(join(ROOT, 'services'))) {
    const srcDir = join(ROOT, 'services', svcDir, 'src');
    for (const file of walk(srcDir)) {
      if (!file.endsWith('.controller.ts') || file.includes('.spec.')) continue;
      const src = readFileSync(file, 'utf8');
      const lines = src.split('\n');
      // A single file may declare SEVERAL controllers with different base
      // paths (e.g. projects.controller.ts declares both @Controller('projects')
      // and @Controller('clients')). Taking only the first match attributes
      // every later controller's routes to the wrong base path — which then
      // fabricates duplicate- and shadowed-route findings downstream. Build an
      // ordered table of controller blocks and resolve each route to the block
      // it actually sits in.
      //
      // @Controller accepts a string ('auth') or an options object
      // ({ path: 'scim/v2/Users', version: VERSION_NEUTRAL }); both are matched.
      const blocks = [];
      lines.forEach((line, idx) => {
        const m =
          line.match(/@Controller\(\s*['"`]([^'"`]*)['"`]/) ??
          line.match(/@Controller\(\s*\{[^}]*\bpath:\s*['"`]([^'"`]*)['"`]/);
        if (m) blocks.push({ line: idx, base: m[1] });
        else if (/@Controller\(/.test(line)) blocks.push({ line: idx, base: '' });
      });
      /** The controller block a given line belongs to. */
      const blockFor = (idx) => {
        let found = { line: -1, base: '' };
        for (const b of blocks) {
          if (b.line <= idx) found = b;
          else break;
        }
        return found;
      };
      /**
       * Class-level decorators apply to every route in that controller (health
       * controllers mark the whole class @Public(); SCIM adds @UseGuards).
       * Scope the head to the lines between the previous controller block and
       * this one, so one class's @Public() is never credited to the next.
       */
      const classHeadFor = (blockLine) => {
        const prev = blocks.filter((b) => b.line < blockLine).pop();
        const from = prev ? prev.line : 0;
        const decl = lines.findIndex(
          (l, i) => i >= blockLine && /export\s+(?:abstract\s+)?class\s/.test(l),
        );
        return lines.slice(from, decl > 0 ? decl : blockLine + 1).join('\n');
      };
      lines.forEach((line, i) => {
        for (const verb of HTTP_DECORATORS) {
          const m = line.match(new RegExp(`@${verb}\\(\\s*(?:['"\`]([^'"\`]*)['"\`])?`));
          if (!m) continue;
          const block = blockFor(i);
          const base = block.base;
          const classHead = classHeadFor(block.line < 0 ? 0 : block.line);
          const classPublic = /@Public\(\)/.test(classHead);
          const classInternal = /@Internal\(\)/.test(classHead);
          const classPerm = classHead.match(/@RequirePermission\(\s*['"`]([^'"`]+)['"`]/);
          // Decorators may sit either side of the HTTP verb — `@Public()` above
          // `@Post('login')`, `@RequirePermission(...)` below it — so the window
          // must span both directions. It is clipped at the previous route
          // decorator so a neighbouring route's guard is never miscredited.
          let start = i - 1;
          while (
            start > 0 &&
            !HTTP_DECORATORS.some((v) => new RegExp(`@${v}\\(`).test(lines[start])) &&
            i - start < 8
          ) {
            start -= 1;
          }
          const ahead = lines.slice(start + 1, i + 8).join('\n');
          // The authz package exposes four route-gating decorators, not one.
          // Detecting only @RequirePermission mis-reports the 35 ownership-gated
          // and 19 any-of-gated routes as completely unguarded.
          // Permission keys are frequently hoisted into a module const
          // (`const MANAGE = 'platform.fields.manage'`) rather than inlined, so
          // a string-literal-only match reports whole controllers as unguarded.
          const perm =
            ahead.match(/@RequirePermission\(\s*['"`]([^'"`]+)['"`]/) ??
            ahead.match(/@RequirePermission\(\s*([A-Z][A-Z0-9_]*)\s*\)/);
          const anyPerm = ahead.match(/@RequireAnyPermission\(([^)]*)\)/);
          const ownership = ahead.match(/@RequireOwnershipOr\(\s*['"`]([^'"`]+)['"`]/);
          const flag = ahead.match(/@RequireFlag\(\s*['"`]([^'"`]+)['"`]/);
          routes.push({
            service: svcDir,
            method: verb.toUpperCase(),
            path: `/${[base, m[1] ?? ''].filter(Boolean).join('/')}`.replace(/\/+/g, '/'),
            file: rel(file),
            line: i + 1,
            permission: perm
              ? perm[1]
              : anyPerm
                ? `ANY(${anyPerm[1].trim().slice(0, 80)})`
                : ownership
                  ? `OWNERSHIP_OR(${ownership[1]})`
                  : flag
                    ? `FLAG(${flag[1]})`
                    : classPerm
                      ? `${classPerm[1]} (class-level)`
                      : null,
            isPublic: /@Public\(\)/.test(ahead) || classPublic,
            isInternal: /@Internal\(\)/.test(ahead) || classInternal,
          });
        }
      });
    }
  }

  // --- SDK methods ---
  const sdkMethods = [];
  for (const file of walk(join(ROOT, 'packages', 'sdk', 'src'))) {
    if (file.includes('.spec.')) continue;
    const src = readFileSync(file, 'utf8');
    src.split('\n').forEach((line, i) => {
      const m = line.match(/^\s{2}(?:async\s+)?([a-z][A-Za-z0-9_]*)\s*(?:<[^>]*>)?\s*\(/);
      if (m && !['constructor', 'if', 'for', 'while', 'switch', 'catch', 'return'].includes(m[1])) {
        sdkMethods.push({ method: m[1], file: rel(file), line: i + 1 });
      }
    });
  }

  // --- BFF route handlers (Next.js app router) ---
  const bffRoutes = [];
  for (const app of ['portal', 'admin', 'customer', 'marketing']) {
    const apiDir = join(ROOT, 'apps', app, 'src', 'app', 'api');
    for (const file of walk(apiDir)) {
      if (basename(file) !== 'route.ts') continue;
      const src = readFileSync(file, 'utf8');
      const verbs = [...src.matchAll(/export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)/g)].map(
        (m) => m[1],
      );
      bffRoutes.push({
        app,
        path: '/' + relative(join(ROOT, 'apps', app, 'src', 'app'), file).split('\\').join('/').replace(/\/route\.ts$/, ''),
        verbs,
        file: rel(file),
      });
    }
  }

  return { routes, sdkMethods, bffRoutes };
}

// ---------------------------------------------------------------------------
mkdirSync(OUT_DIR, { recursive: true });

const components = componentInventory();
const overlays = overlayInventory();
const api = apiInventory();

writeFileSync(join(OUT_DIR, 'components.json'), JSON.stringify(components, null, 2));
writeFileSync(join(OUT_DIR, 'overlays.json'), JSON.stringify(overlays, null, 2));
writeFileSync(join(OUT_DIR, 'api.json'), JSON.stringify(api, null, 2));

const noStory = components.filter((c) => !c.hasStory);
const noSpec = components.filter((c) => !c.hasSpec);
const unused = components.filter((c) => c.usageCount === 0);
const unguarded = api.routes.filter((r) => !r.permission && !r.isPublic && !r.isInternal);

console.log('=== COMPONENTS ===');
console.log(`total=${components.length} primitives=${components.filter((c) => c.layer === 'primitive').length} patterns=${components.filter((c) => c.layer === 'pattern').length}`);
console.log(`without story=${noStory.length} without spec=${noSpec.length} unused-in-apps=${unused.length}`);
console.log(`  unused: ${unused.map((c) => c.name).join(', ') || '(none)'}`);
console.log(`  no spec: ${noSpec.map((c) => c.name).join(', ') || '(none)'}`);
console.log('');
console.log('=== OVERLAYS ===');
const byTag = {};
for (const o of overlays) byTag[o.overlay] = (byTag[o.overlay] ?? 0) + 1;
console.log(Object.entries(byTag).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(' '));
console.log(`total overlay sites=${overlays.length}`);
console.log('');
console.log('=== API ===');
console.log(`service routes=${api.routes.length} sdk methods=${api.sdkMethods.length} bff routes=${api.bffRoutes.length}`);
console.log(`routes with NO permission/@Public/@Internal = ${unguarded.length}`);
for (const r of unguarded.slice(0, 25)) console.log(`  ${r.method} ${r.path}  (${r.file}:${r.line})`);
if (unguarded.length > 25) console.log(`  ... +${unguarded.length - 25} more`);
