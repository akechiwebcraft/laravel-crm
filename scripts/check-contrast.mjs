#!/usr/bin/env node
/**
 * WCAG contrast gate for every design token surface in the product.
 *
 * History: this started as `check-dark-contrast.mjs` (doc 14 FR4), which read
 * only the **`.dark` block of `apps/portal/src/app/globals.css`**. That narrow
 * scope is precisely why the 2026-08-05 production audit's live axe crawl found
 * 246 of 385 page/viewport combinations failing on **light**-mode tokens: the
 * gate was green the whole time because it never looked at them. The colours it
 * did check were fine; the ones it didn't were not.
 *
 * It now checks all four surfaces —
 *   • apps/portal/src/app/globals.css   :root (light) and .dark
 *   • packages/ui/src/styles/globals.css :root (light) and .dark  (admin +
 *     customer + Storybook render from these)
 * — parsing both hex and `oklch()` notation, and covers the three ways a token
 * actually reaches a pixel:
 *   1. foreground token on its paired surface        (e.g. --card-foreground on --card)
 *   2. a semantic colour used as *text*              (e.g. text-success on --card)
 *   3. a semantic colour used as text on a **tint of itself** — the Alert and
 *      soft-Badge variants render `text-success` on `bg-success/5…/15`, which is
 *      strictly harder than plain white and was the binding constraint in the
 *      audit.
 *
 * Usage: node scripts/check-contrast.mjs [--write]
 *   --write   also (re)generate docs/contrast-audit.md
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const REPORT_PATH = join(REPO_ROOT, 'docs/contrast-audit.md');
const write = process.argv.includes('--write');

const NORMAL_TEXT = 4.5;
const UI_COMPONENT = 3.0;

// ── Colour math ───────────────────────────────────────────────────────────
function parseHex(value) {
  let hex = value.slice(1);
  if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
  return {
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
    a: hex.length >= 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
  };
}

/** oklch(L C H) / oklch(L C H / A) → sRGB 0-255. L may be a 0-1 number or a percentage. */
function parseOklch(value) {
  const inner = value.slice(value.indexOf('(') + 1, value.lastIndexOf(')'));
  const [coords, alphaPart] = inner.split('/').map((s) => s.trim());
  const [lRaw, cRaw, hRaw] = coords.split(/\s+/);
  const Lp = lRaw.endsWith('%') ? Number.parseFloat(lRaw) / 100 : Number.parseFloat(lRaw);
  const C = Number.parseFloat(cRaw ?? '0');
  const Hdeg = Number.parseFloat(hRaw ?? '0');
  let a = 1;
  if (alphaPart) a = alphaPart.endsWith('%') ? Number.parseFloat(alphaPart) / 100 : Number.parseFloat(alphaPart);

  const h = (Hdeg * Math.PI) / 180;
  const aa = C * Math.cos(h);
  const bb = C * Math.sin(h);
  const l_ = Lp + 0.3963377774 * aa + 0.2158037573 * bb;
  const m_ = Lp - 0.1055613458 * aa - 0.0638541728 * bb;
  const s_ = Lp - 0.0894841775 * aa - 1.291485548 * bb;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  const lr = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const lg = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const lb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const gam = (t) => (t <= 0.0031308 ? 12.92 * t : 1.055 * Math.pow(t, 1 / 2.4) - 0.055);
  const clamp = (v) => Math.max(0, Math.min(255, gam(v) * 255));
  return { r: clamp(lr), g: clamp(lg), b: clamp(lb), a };
}

function parseColor(value) {
  const v = value.trim();
  if (v.startsWith('#')) return parseHex(v);
  if (v.startsWith('oklch')) return parseOklch(v);
  const m = v.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b, a = 1] = m[1].split(',').map((s) => Number.parseFloat(s.trim()));
    return { r, g, b, a };
  }
  throw new Error(`Unrecognized color: ${value}`);
}

/** Alpha-composite `fg` (with its own alpha) over an opaque `bg`. */
function blend(fg, bg) {
  const a = fg.a;
  return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a), a: 1 };
}

function relativeLuminance({ r, g, b }) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const toHex = (c) =>
  '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

// ── Token extraction ──────────────────────────────────────────────────────
/**
 * Merge every `selector { … }` block's colour declarations. A file may declare
 * the same selector more than once (the portal splits core tokens and
 * header/brand tokens into two `:root` blocks).
 */
function extractTokens(source, selector) {
  const tokens = {};
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const blockRe = new RegExp(`(?:^|[\\s}])${escaped}\\s*\\{([^}]*)\\}`, 'g');
  let block;
  while ((block = blockRe.exec(source))) {
    const declRe = /--([\w-]+):\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|oklch\([^)]+\));/g;
    let decl;
    while ((decl = declRe.exec(block[1]))) tokens[decl[1]] = decl[2];
  }
  return tokens;
}

const SURFACES = [
  {
    name: 'portal · light',
    file: 'apps/portal/src/app/globals.css',
    selector: ':root',
    note: 'Business portal ("Projectile" reskin) — overrides every shared token.',
  },
  { name: 'portal · dark', file: 'apps/portal/src/app/globals.css', selector: '.dark' },
  {
    name: '@rocketcrm/ui · light',
    file: 'packages/ui/src/styles/globals.css',
    selector: ':root',
    note: 'Rendered by admin, customer and Storybook.',
  },
  { name: '@rocketcrm/ui · dark', file: 'packages/ui/src/styles/globals.css', selector: '.dark' },
  {
    name: 'marketing (standalone, dark-only)',
    file: 'apps/marketing/src/app/globals.css',
    selector: '@theme',
    prefix: 'color-',
    note: 'Independent palette — does not consume @rocketcrm/ui tokens.',
    // Its own naming scheme (bg/surface/fg/brand), so it needs its own pairs.
    pairs: [
      ['Body text on page background', 'fg', 'bg', NORMAL_TEXT],
      ['Body text on soft background', 'fg', 'bg-soft', NORMAL_TEXT],
      ['Body text on surface', 'fg', 'surface', NORMAL_TEXT],
      ['Muted text on page background', 'fg-muted', 'bg', NORMAL_TEXT],
      ['Muted text on soft background', 'fg-muted', 'bg-soft', NORMAL_TEXT],
      ['Muted text on surface', 'fg-muted', 'surface', NORMAL_TEXT],
      ['Muted text on surface-2', 'fg-muted', 'surface-2', NORMAL_TEXT],
      ['Subtle text on page background', 'fg-subtle', 'bg', NORMAL_TEXT],
      ['Subtle text on soft background', 'fg-subtle', 'bg-soft', NORMAL_TEXT],
      ['Subtle text on surface', 'fg-subtle', 'surface', NORMAL_TEXT],
      // The CTA is literally `text-white`, not --color-fg.
      ['Primary CTA label (white on brand)', '#ffffff', 'brand', NORMAL_TEXT],
      ['Primary CTA hover label (white on brand-600)', '#ffffff', 'brand-600', NORMAL_TEXT],
      ['Brand link text on page background', 'brand-400', 'bg', NORMAL_TEXT],
      ['Brand link text on surface', 'brand-400', 'surface', NORMAL_TEXT],
      ['Accent text on page background', 'accent', 'bg', NORMAL_TEXT],
      // --color-border is decorative (section rules, card edges) and exempt;
      // --color-border-strong is the contact form's field boundary, which is not.
      ['Form field border on soft background', 'border-strong', 'bg-soft', UI_COMPONENT],
      ['Form field border on page background', 'border-strong', 'bg', UI_COMPONENT],
      ['Form field border on surface', 'border-strong', 'surface', UI_COMPONENT],
    ],
    // No shared semantic tokens on this surface.
    semantic: [],
  },
];

// ── The pairs actually combined in the UI ────────────────────────────────
/** foreground-token → surface-token pairs. */
const PAIRS = [
  ['Page body text', 'foreground', 'background', NORMAL_TEXT],
  ['Card text', 'card-foreground', 'card', NORMAL_TEXT],
  ['Popover text', 'popover-foreground', 'popover', NORMAL_TEXT],
  ['Muted text on page background', 'muted-foreground', 'background', NORMAL_TEXT],
  ['Muted text on card', 'muted-foreground', 'card', NORMAL_TEXT],
  ['Muted text on muted surface', 'muted-foreground', 'muted', NORMAL_TEXT],
  ['Primary button text', 'primary-foreground', 'primary', NORMAL_TEXT],
  ['Secondary button text', 'secondary-foreground', 'secondary', NORMAL_TEXT],
  ['Accent text on accent surface', 'accent-foreground', 'accent', NORMAL_TEXT],
  // The active nav item: `text-primary` on `bg-accent`. Missing from the first
  // version of this list, and a live crawl found it failing at 4.45:1.
  ['Primary text on accent surface (active nav item)', 'primary', 'accent', NORMAL_TEXT],
  ['Primary text on card', 'primary', 'card', NORMAL_TEXT],
  ['Primary text on page background', 'primary', 'background', NORMAL_TEXT],
  ['Link text on card', 'primary', 'card', NORMAL_TEXT],
  ['Billable pill text (success-soft)', 'success-soft-foreground', 'success-soft', NORMAL_TEXT],
  ['Icon rail default text', 'sidebar-foreground', 'sidebar', NORMAL_TEXT],
  ['Icon rail active/selected text', 'sidebar-accent-foreground', 'sidebar-accent', NORMAL_TEXT],
  ['Header band text', 'header-foreground', 'header', NORMAL_TEXT],
  ['Breadcrumb link (75% header-foreground)', 'header-foreground/75', 'header', NORMAL_TEXT],
  ['Breadcrumb separator icon (50%, decorative)', 'header-foreground/50', 'header', UI_COMPONENT],
  ['Timesheet +/- buttons (brand on brand-soft)', 'brand', 'brand-soft', UI_COMPONENT],
  ['Focus ring vs. page background', 'ring', 'background', UI_COMPONENT],
  ['Input border vs. card', 'input', 'card', UI_COMPONENT],
];

/** Semantic colours used both as a fill (with their -foreground) and as text. */
const SEMANTIC = ['destructive', 'success', 'warning', 'info'];
/** Alpha tints of a semantic colour that real components put its own text on. */
const TINTS = [5, 10, 15];

function buildChecks(tokens, surface) {
  const checks = [];
  for (const [label, fg, bg, min] of surface.pairs ?? PAIRS) {
    if (resolvable(tokens, fg) && resolvable(tokens, bg)) checks.push({ label, fg, bg, min });
  }
  for (const s of surface.semantic ?? SEMANTIC) {
    if (!tokens[s]) continue;
    if (tokens[`${s}-foreground`]) {
      checks.push({ label: `${s} fill — its foreground on it`, fg: `${s}-foreground`, bg: s, min: NORMAL_TEXT });
      // Hover. Button darkens solid fills with color-mix(…, black) at 88%
      // precisely because these tokens have no headroom to spend: the old
      // `hover:bg-X/90` blended toward the surface and measured 4.32:1 live.
      // A hovered control is still text on a background and still owes AA.
      checks.push({
        label: `${s} fill — hover (88% toward black)`,
        fg: `${s}-foreground`,
        bg: `${s}!88`,
        min: NORMAL_TEXT,
      });
    }
    for (const surface of ['background', 'card']) {
      if (!tokens[surface]) continue;
      checks.push({ label: `text-${s} on ${surface}`, fg: s, bg: surface, min: NORMAL_TEXT });
      for (const t of TINTS) {
        checks.push({
          label: `text-${s} on bg-${s}/${t} over ${surface}`,
          fg: s,
          bg: `${s}/${t}@${surface}`,
          min: NORMAL_TEXT,
        });
      }
    }
  }
  return checks;
}

function resolvable(tokens, spec) {
  if (spec.startsWith('#')) return true; // literal colour (e.g. a hard-coded text-white)
  return Boolean(tokens[spec.split('/')[0].split('@')[0].split('!')[0]]);
}

/**
 * Resolve a spec to an opaque colour.
 *   "muted"                → the token
 *   "foreground/75"        → token at 75% opacity (still carrying alpha)
 *   "success/10@card"      → token at 10% composited over --card (opaque result)
 */
function resolve(tokens, spec) {
  if (spec.startsWith('#')) return parseColor(spec);
  // "token!88" — color-mix(in srgb, token 88%, black), the hover darkening.
  if (spec.includes('!')) {
    const [name, pct] = spec.split('!');
    const base = resolve(tokens, name);
    const k = Number.parseInt(pct, 10) / 100;
    return { r: base.r * k, g: base.g * k, b: base.b * k, a: 1 };
  }
  const [lhs, over] = spec.split('@');
  const [name, opacityStr] = lhs.split('/');
  const raw = tokens[name];
  if (!raw) throw new Error(`Unknown token --${name}`);
  const color = parseColor(raw);
  if (opacityStr) color.a = Number.parseInt(opacityStr, 10) / 100;
  if (over) return blend(color, resolve(tokens, over));
  return color;
}

// ── Run ───────────────────────────────────────────────────────────────────
const sections = [];
let failedTotal = 0;
let checkedTotal = 0;

for (const surface of SURFACES) {
  const css = readFileSync(join(REPO_ROOT, surface.file), 'utf8');
  let tokens = extractTokens(css, surface.selector);
  if (surface.prefix) {
    // Marketing names its tokens --color-fg etc.; strip the prefix so the pair
    // list can refer to them the same way the others do.
    tokens = Object.fromEntries(
      Object.entries(tokens)
        .filter(([k]) => k.startsWith(surface.prefix))
        .map(([k, v]) => [k.slice(surface.prefix.length), v]),
    );
  }
  if (Object.keys(tokens).length === 0) {
    console.error(`check-contrast: FAIL — no tokens parsed from ${surface.file} ${surface.selector}`);
    process.exit(1);
  }

  const results = buildChecks(tokens, surface).map((check) => {
    const bg = resolve(tokens, check.bg);
    const fgRaw = resolve(tokens, check.fg);
    const fg = fgRaw.a < 1 ? blend(fgRaw, bg) : fgRaw;
    const ratio = contrastRatio(fg, bg);
    return { ...check, ratio, fgHex: toHex(fg), bgHex: toHex(bg), pass: ratio >= check.min };
  });

  checkedTotal += results.length;
  const failed = results.filter((r) => !r.pass);
  failedTotal += failed.length;
  sections.push({ surface, results, failed });
}

// ── Report ────────────────────────────────────────────────────────────────
const lines = [
  '# Design-token contrast audit',
  '',
  'Generated by `scripts/check-contrast.mjs`. WCAG 2.x thresholds: **4.5:1** for normal text,',
  '**3:1** for large text / non-text UI components (focus indicators, icon-only controls, borders).',
  '',
  'Every semantic colour is checked three ways, because that is how each one reaches a pixel:',
  'as a fill behind its `-foreground` token, as text on the page/card surface, and as text on a',
  '5–15% tint of itself (the Alert and soft-Badge variants). The tint case is usually the binding one.',
  '',
];

for (const { surface, results, failed } of sections) {
  lines.push(`## ${surface.name}`, '');
  lines.push(`\`${surface.file}\` → \`${surface.selector}\`${surface.note ? ` — ${surface.note}` : ''}`, '');
  lines.push('| Pair | Foreground | Background | Ratio | Required | Result |');
  lines.push('|---|---|---|---|---|---|');
  for (const r of results) {
    lines.push(
      `| ${r.label} | \`${r.fgHex}\` | \`${r.bgHex}\` | ${r.ratio.toFixed(2)}:1 | ${r.min}:1 | ${r.pass ? '✅ pass' : '❌ FAIL'} |`,
    );
  }
  lines.push('');
  if (failed.length > 0) {
    lines.push(`**${failed.length} failing pair(s) on this surface:**`, '');
    for (const f of failed) lines.push(`- \`${f.label}\` — ${f.ratio.toFixed(2)}:1, needs ${f.min}:1`);
    lines.push('');
  }
}

const report = lines.join('\n');
console.log(report);

if (write) {
  writeFileSync(REPORT_PATH, report);
  console.log(`\nWrote ${REPORT_PATH}`);
}

if (failedTotal > 0) {
  console.error(`\ncheck-contrast: FAIL — ${failedTotal} of ${checkedTotal} pair(s) below their WCAG threshold.`);
  process.exit(1);
}
console.log(`\ncheck-contrast: OK — all ${checkedTotal} pairs across ${SURFACES.length} token surfaces meet their WCAG threshold.`);
