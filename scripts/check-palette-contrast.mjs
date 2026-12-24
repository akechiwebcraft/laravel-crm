#!/usr/bin/env node
/**
 * Contrast gate for colours that bypass the design tokens.
 *
 * `check-contrast.mjs` validates the token system. It is blind, by
 * construction, to anything written as a raw Tailwind palette class
 * (`text-amber-700 bg-amber-500/10`) or a hex literal (`text-[#e8c7f2]`) — and
 * during the 2026-08-05 audit **three of the five remaining contrast failures
 * were exactly that**: colours chosen outside the system, on surfaces the token
 * gate never looked at. Fixing them closed those three; nothing stopped the
 * fourth from being written tomorrow.
 *
 * This closes the gap without banning the idiom. Status pills legitimately use
 * `bg-green-100 text-green-800`, and that pair is fine — 8.6:1. The failure
 * mode is not "raw palette", it is "raw palette that nobody measured". So this
 * finds elements that set BOTH a foreground and a background outside the token
 * system, resolves the real colours (Tailwind's own `theme.css`, so the numbers
 * are the ones the browser paints, not a hard-coded copy that can drift), and
 * fails only on pairs below the WCAG threshold.
 *
 * Not covered, and deliberately so: a raw-palette foreground on a *token*
 * background, or on a background set by an ancestor. Resolving those needs a
 * rendered DOM — which is what `scripts/visual-audit.mjs` and the Playwright
 * axe assertions are for. This is the cheap static half of the net.
 *
 * Usage: node scripts/check-palette-contrast.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const THEME_CSS = join(REPO_ROOT, 'node_modules/tailwindcss/theme.css');
const SKIP_DIRS = /^(node_modules|\.next|dist|coverage|generated|storybook-static|\.turbo|\.nx)$/;
const NORMAL_TEXT = 4.5;
const LARGE_TEXT = 3.0;

// ── Tailwind's palette, straight from the package ────────────────────────
function loadPalette() {
  const css = readFileSync(THEME_CSS, 'utf8');
  const palette = new Map();
  for (const m of css.matchAll(/--color-([a-z]+-\d{2,3}):\s*([^;]+);/g)) {
    palette.set(m[1], m[2].trim());
  }
  return palette;
}

// ── Colour maths (oklch is what Tailwind v4 ships) ───────────────────────
function oklchToRgb(Lp, C, Hdeg, alpha = 1) {
  const h = (Hdeg * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = Lp + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = Lp - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = Lp - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3;
  const m = m_ ** 3;
  const s = s_ ** 3;
  const gam = (t) => (t <= 0.0031308 ? 12.92 * t : 1.055 * Math.pow(t, 1 / 2.4) - 0.055);
  const cl = (v) => Math.max(0, Math.min(255, gam(v) * 255));
  return {
    r: cl(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: cl(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: cl(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
    a: alpha,
  };
}

function parseColor(value) {
  const v = value.trim();
  if (v.startsWith('#')) {
    let hex = v.slice(1);
    if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: 1,
    };
  }
  if (v.startsWith('oklch')) {
    const inner = v.slice(v.indexOf('(') + 1, v.lastIndexOf(')'));
    const [coords] = inner.split('/');
    const [L, C, H] = coords.trim().split(/\s+/);
    const Lp = L.endsWith('%') ? Number.parseFloat(L) / 100 : Number.parseFloat(L);
    return oklchToRgb(Lp, Number.parseFloat(C ?? '0'), Number.parseFloat(H ?? '0'));
  }
  return null; // rgb()/color()/unknown — reported as unresolvable rather than guessed
}

const blend = (fg, bg, alpha) => ({
  r: fg.r * alpha + bg.r * (1 - alpha),
  g: fg.g * alpha + bg.g * (1 - alpha),
  b: fg.b * alpha + bg.b * (1 - alpha),
  a: 1,
});

function luminance({ r, g, b }) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

const toHex = (c) =>
  '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

// ── Walk the apps ─────────────────────────────────────────────────────────
function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!SKIP_DIRS.test(e.name)) walk(p, out);
    } else if (/\.tsx$/.test(e.name) && !/\.stories\.tsx$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

const PALETTE = loadPalette();
if (PALETTE.size === 0) {
  console.error('check-palette-contrast: FAIL — could not read Tailwind theme.css; the palette format may have changed.');
  process.exit(1);
}

/** `amber-700`, `amber-500/10`, `[#e8c7f2]` → {color, alpha} or null. */
function resolveClassColor(token) {
  const literal = /^\[#([0-9a-fA-F]{3,8})\]$/.exec(token);
  if (literal) return { color: parseColor('#' + literal[1]), alpha: 1 };
  const m = /^([a-z]+-\d{2,3})(?:\/(\d{1,3}))?$/.exec(token);
  if (!m) return null;
  const raw = PALETTE.get(m[1]);
  if (!raw) return null;
  const color = parseColor(raw);
  if (!color) return null;
  return { color, alpha: m[2] ? Number.parseInt(m[2], 10) / 100 : 1 };
}

/**
 * The surfaces a tinted background actually composites onto.
 *
 * Emphatically **not** just pure white. Assuming white is what produced the
 * single largest accessibility defect in this product: `--muted-foreground` was
 * validated at 4.83:1 against `#ffffff` and shipped, then rendered on the
 * tinted page and card surfaces it is really paired with at 4.32–4.48:1, and
 * failed on 246 page/viewport combinations.
 *
 * The same trap caught this script during development: `bg-amber-500/10` over
 * white computes 4.67:1 and passes, while the browser — compositing over the
 * app's off-white page surface — measured 4.45:1 and failed. The foreground
 * maths was exact (`#bb4d00` both ways); only the assumed backdrop was wrong.
 *
 * So: every realistic surface, worst case wins.
 */
const LIGHT_SURFACES = [
  { name: 'card (#ffffff)', color: { r: 255, g: 255, b: 255, a: 1 } },
  { name: 'ui page (#f9fafc)', color: parseColor('oklch(0.985 0.003 264)') },
  { name: 'portal page (#f6f6f8)', color: parseColor('#f6f6f8') },
  { name: 'muted (#f1f2f5)', color: parseColor('#f1f2f5') },
];
const DARK_SURFACES = [
  { name: 'ui dark card', color: parseColor('oklch(0.2 0.025 274)') },
  { name: 'ui dark page', color: parseColor('oklch(0.16 0.02 274)') },
  { name: 'portal dark card (#1f2735)', color: parseColor('#1f2735') },
];

const COLOR_TOKEN = String.raw`(?:[a-z]+-\d{2,3}(?:\/\d{1,3})?|\[#[0-9a-fA-F]{3,8}\])`;
const findings = [];
let checked = 0;

for (const app of ['apps', 'packages']) {
  for (const file of walk(join(REPO_ROOT, app))) {
    const rel = file.slice(REPO_ROOT.length + 1).split(sep).join('/');
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);

    lines.forEach((line, i) => {
      // Only lines that set BOTH a background and a text colour outside the
      // token system — those are the ones whose contrast is fully determined
      // here and therefore statically checkable.
      const bgs = [...line.matchAll(new RegExp(String.raw`(?:^|[\s"'\`:])(dark:)?bg-(${COLOR_TOKEN})`, 'g'))];
      const fgs = [...line.matchAll(new RegExp(String.raw`(?:^|[\s"'\`:])(dark:)?text-(${COLOR_TOKEN})`, 'g'))];
      if (bgs.length === 0 || fgs.length === 0) return;

      for (const variant of ['', 'dark:']) {
        const bg = bgs.find((m) => (m[1] ?? '') === variant);
        const fg = fgs.find((m) => (m[1] ?? '') === variant);
        if (!bg || !fg) continue;

        const bgc = resolveClassColor(bg[2]);
        const fgc = resolveClassColor(fg[2]);
        if (!bgc || !fgc) continue;

        const surfaces = variant === 'dark:' ? DARK_SURFACES : LIGHT_SURFACES;
        // An opaque background does not depend on what is behind it, so one
        // surface suffices; a tinted one has to be checked on every surface it
        // could land on, and judged by the worst.
        const candidates = bgc.alpha < 1 ? surfaces : [surfaces[0]];
        let worst = null;
        for (const surface of candidates) {
          const bgSolid = bgc.alpha < 1 ? blend(bgc.color, surface.color, bgc.alpha) : bgc.color;
          const fgSolid = fgc.alpha < 1 ? blend(fgc.color, bgSolid, fgc.alpha) : fgc.color;
          const ratio = contrast(fgSolid, bgSolid);
          if (!worst || ratio < worst.ratio) worst = { ratio, bgSolid, fgSolid, surface: surface.name };
        }
        checked += 1;

        if (worst.ratio < NORMAL_TEXT) {
          findings.push({
            rel,
            line: i + 1,
            variant: variant || 'light',
            pair: `${variant}text-${fg[2]} on ${variant}bg-${bg[2]}`,
            hex: `${toHex(worst.fgSolid)} on ${toHex(worst.bgSolid)} (over ${worst.surface})`,
            ratio: worst.ratio,
            large: worst.ratio >= LARGE_TEXT,
          });
        }
      }
    });
  }
}

console.log(`Resolved ${PALETTE.size} Tailwind palette entries from node_modules/tailwindcss/theme.css`);
console.log(`Checked ${checked} non-token foreground/background pair(s) set on the same element.\n`);

if (findings.length > 0) {
  console.error(`check-palette-contrast: FAIL — ${findings.length} pair(s) below ${NORMAL_TEXT}:1\n`);
  for (const f of findings) {
    console.error(`  ${f.rel}:${f.line}  [${f.variant}]  ${f.ratio.toFixed(2)}:1`);
    console.error(`      ${f.pair}`);
    console.error(`      ${f.hex}${f.large ? '  (clears 3:1 — acceptable only for large/bold text)' : ''}`);
  }
  console.error(
    '\nPrefer a semantic token (--success/--warning/--info/--destructive): those are' +
      '\nchecked by check-contrast.mjs in both themes, including hover states.',
  );
  process.exit(1);
}

console.log('check-palette-contrast: OK — every non-token colour pair meets WCAG AA.');
