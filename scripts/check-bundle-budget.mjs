#!/usr/bin/env node
/**
 * Bundle size budgets (doc 11 FR6). Next 16 + Turbopack no longer prints a
 * "First Load JS" table on `next build`, and ships no `app-build-manifest.json`
 * — the only remaining route→chunk mapping lives in each route's own
 * `page_client-reference-manifest.js` (the RSC client-module registry) plus
 * the sibling `build-manifest.json` (shared framework/runtime chunks every
 * page pays). This script reads those directly, computes real gzip sizes,
 * groups routes by their Next "route group" folder (e.g. `(portal)`), and
 * fails the build when a group's worst-case route exceeds its budget.
 *
 * Usage:
 *   node scripts/check-bundle-budget.mjs <appDir>            # check against committed budgets
 *   node scripts/check-bundle-budget.mjs <appDir> --write    # (re)write budgets from the current build, +15% headroom
 *
 * `<appDir>` is relative to the repo root, e.g. `apps/portal`, and must
 * already have a production `.next` build (`next build`) present.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BUDGETS_PATH = join(REPO_ROOT, 'bundle-budgets.json');
const HEADROOM = 1.15; // 15% slack above the current build when (re)writing budgets.

const [, , appDirArg, flag] = process.argv;
if (!appDirArg) {
  console.error('Usage: node scripts/check-bundle-budget.mjs <appDir> [--write]');
  process.exit(2);
}
const appDir = join(REPO_ROOT, appDirArg);
const appName = appDirArg.replace(/^apps[\\/]/, '').replace(/[\\/]$/, '');
const write = flag === '--write';

const nextDir = join(appDir, '.next');
const serverAppDir = join(nextDir, 'server', 'app');
if (!existsSync(serverAppDir)) {
  console.error(`No production build found at ${relative(REPO_ROOT, serverAppDir)} — run \`next build\` first.`);
  process.exit(2);
}

/** Recursively find every `page_client-reference-manifest.js` under `dir`. */
function findManifests(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      out.push(...findManifests(full));
    } else if (entry === 'page_client-reference-manifest.js') {
      out.push(full);
    }
  }
  return out;
}

const gzipCache = new Map();
function gzipSize(absPath) {
  if (gzipCache.has(absPath)) return gzipCache.get(absPath);
  let size = 0;
  try {
    size = gzipSync(readFileSync(absPath)).length;
  } catch {
    size = 0; // chunk referenced but not on disk (e.g. server-only) — ignore.
  }
  gzipCache.set(absPath, size);
  return size;
}

/** First `(group)` path segment in a route key, else 'root'. */
function routeGroup(routeKey) {
  const match = routeKey.match(/\(([^)]+)\)/);
  return match ? match[1] : 'root';
}

/** Resolve a manifest chunk reference (e.g. "/_next/static/chunks/x.js" or
 * "static/chunks/x.js") to an absolute path under this app's `.next/`. */
function resolveChunk(ref) {
  const cleaned = ref.replace(/^\/_next\//, '').replace(/^\//, '');
  return join(nextDir, cleaned);
}

const manifestFiles = findManifests(serverAppDir);
const perRouteBytes = new Map(); // routeKey -> total gzip bytes

for (const manifestFile of manifestFiles) {
  const src = readFileSync(manifestFile, 'utf-8');
  const match = src.match(/globalThis\.__RSC_MANIFEST\["([^"]+)"\]\s*=\s*(\{[\s\S]*\});?\s*$/m);
  if (!match) continue;
  const [, routeKey, jsonLiteral] = match;
  let rsc;
  try {
    rsc = JSON.parse(jsonLiteral);
  } catch {
    continue;
  }

  const chunkSet = new Set();
  for (const mod of Object.values(rsc.clientModules ?? {})) {
    for (const chunk of mod.chunks ?? []) {
      if (typeof chunk === 'string' && chunk.endsWith('.js')) chunkSet.add(chunk);
    }
  }

  // Shared baseline (framework/runtime/polyfills) from the sibling build-manifest.json.
  const siblingManifest = join(dirname(manifestFile), 'build-manifest.json');
  if (existsSync(siblingManifest)) {
    const bm = JSON.parse(readFileSync(siblingManifest, 'utf-8'));
    for (const f of [...(bm.rootMainFiles ?? []), ...(bm.polyfillFiles ?? [])]) chunkSet.add(f);
  }

  let total = 0;
  for (const chunk of chunkSet) total += gzipSize(resolveChunk(chunk));
  perRouteBytes.set(routeKey, total);
}

if (perRouteBytes.size === 0) {
  console.error('No routes found via page_client-reference-manifest.js — Next\'s internal manifest shape may have changed.');
  process.exit(2);
}

// Group by route-group folder; report the worst-case (max) route per group,
// since a budget is meant to catch ANY page in the group ballooning, not the
// group average.
const groupMax = new Map(); // group -> { bytes, route }
for (const [route, bytes] of perRouteBytes) {
  const group = routeGroup(route);
  const current = groupMax.get(group);
  if (!current || bytes > current.bytes) groupMax.set(group, { bytes, route });
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`;

if (write) {
  const budgets = existsSync(BUDGETS_PATH) ? JSON.parse(readFileSync(BUDGETS_PATH, 'utf-8')) : {};
  budgets[appName] = {};
  for (const [group, { bytes, route }] of groupMax) {
    const budgetBytes = Math.ceil((bytes * HEADROOM) / 1024) * 1024;
    budgets[appName][group] = budgetBytes;
    console.log(`${appName}/${group}: current ${kb(bytes)} (worst: ${route}) -> budget ${kb(budgetBytes)}`);
  }
  writeFileSync(BUDGETS_PATH, `${JSON.stringify(budgets, null, 2)}\n`);
  console.log(`Wrote ${relative(REPO_ROOT, BUDGETS_PATH)}`);
  process.exit(0);
}

if (!existsSync(BUDGETS_PATH)) {
  console.error(`No ${relative(REPO_ROOT, BUDGETS_PATH)} found — run with --write once to establish a baseline.`);
  process.exit(2);
}
const allBudgets = JSON.parse(readFileSync(BUDGETS_PATH, 'utf-8'));
const appBudgets = allBudgets[appName];
if (!appBudgets) {
  console.error(`No budgets recorded for "${appName}" in ${relative(REPO_ROOT, BUDGETS_PATH)} — run with --write once.`);
  process.exit(2);
}

let failed = false;
for (const [group, { bytes, route }] of groupMax) {
  const budget = appBudgets[group];
  if (budget === undefined) {
    console.warn(`⚠ ${appName}/${group}: no budget recorded (current worst: ${kb(bytes)}, route ${route}) — add it via --write.`);
    continue;
  }
  const over = bytes > budget;
  const icon = over ? '✗' : '✓';
  console.log(`${icon} ${appName}/${group}: ${kb(bytes)} / ${kb(budget)} budget (worst: ${route})`);
  if (over) failed = true;
}

if (failed) {
  console.error(`\nBundle budget exceeded for ${appName}. Investigate the regression (recharts/lucide-react are the known heavy deps) or raise the budget deliberately via --write.`);
  process.exit(1);
}
console.log(`\n${appName}: all route groups within budget.`);
