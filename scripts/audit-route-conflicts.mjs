/**
 * Detects route-level defects in the generated API inventory:
 *
 *  1. DUPLICATE ROUTES  — the same METHOD + path declared twice in one service.
 *     Nest resolves the first match, so the second is dead code that looks live.
 *
 *  2. SHADOWED ROUTES   — a literal segment route declared AFTER a param route
 *     that would swallow it (e.g. GET /deals/:id before GET /deals/summary).
 *     This is the classic silent 404/wrong-handler bug: /deals/summary is
 *     matched by /deals/:id with id="summary".
 *
 * Reads docs/audit/api.json (produced by audit-inventory.mjs).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const api = JSON.parse(readFileSync(join(process.cwd(), 'docs', 'audit', 'api.json'), 'utf8'));

// --- 1. exact duplicates ----------------------------------------------------
const seen = new Map();
const duplicates = [];
for (const r of api.routes) {
  const key = `${r.service}|${r.method}|${r.path}`;
  if (seen.has(key)) duplicates.push({ ...r, firstAt: seen.get(key) });
  else seen.set(key, `${r.file}:${r.line}`);
}

// --- 2. param-route shadowing ----------------------------------------------
/** Split a path into segments, marking `:param` positions. */
const segs = (p) => p.split('/').filter(Boolean);

const shadowed = [];
const byServiceMethod = {};
for (const r of api.routes) {
  (byServiceMethod[`${r.service}|${r.method}`] ??= []).push(r);
}

for (const [, routes] of Object.entries(byServiceMethod)) {
  // Declaration order within a file is what Nest uses; sort by file then line.
  const ordered = [...routes].sort((a, b) =>
    a.file === b.file ? a.line - b.line : a.file.localeCompare(b.file),
  );
  for (let i = 0; i < ordered.length; i += 1) {
    const later = ordered[i];
    const laterSegs = segs(later.path);
    if (laterSegs.some((s) => s.startsWith(':'))) continue; // only literals can be shadowed

    for (let j = 0; j < i; j += 1) {
      const earlier = ordered[j];
      // Only routes declared in the SAME file can shadow each other by order;
      // across files Nest's module registration order decides, which this
      // static pass cannot know, so restrict the claim to same-file pairs.
      if (earlier.file !== later.file) continue;
      const earlierSegs = segs(earlier.path);
      if (earlierSegs.length !== laterSegs.length) continue;
      const matches = earlierSegs.every(
        (s, k) => s.startsWith(':') || s === laterSegs[k],
      );
      const hasParam = earlierSegs.some((s) => s.startsWith(':'));
      if (matches && hasParam) {
        shadowed.push({
          service: later.service,
          method: later.method,
          shadowedPath: later.path,
          shadowedAt: `${later.file}:${later.line}`,
          byPath: earlier.path,
          byAt: `${earlier.file}:${earlier.line}`,
        });
      }
    }
  }
}

console.log(`routes analysed: ${api.routes.length}`);
console.log(`\n=== EXACT DUPLICATE ROUTES (${duplicates.length}) ===`);
for (const d of duplicates) {
  console.log(`  ${d.service} ${d.method} ${d.path}`);
  console.log(`      first: ${d.firstAt}`);
  console.log(`      again: ${d.file}:${d.line}`);
}

console.log(`\n=== LITERAL ROUTES SHADOWED BY AN EARLIER PARAM ROUTE (${shadowed.length}) ===`);
for (const s of shadowed) {
  console.log(`  ${s.service} ${s.method} ${s.shadowedPath}`);
  console.log(`      declared at : ${s.shadowedAt}`);
  console.log(`      swallowed by: ${s.byPath}  (${s.byAt})`);
}
if (!duplicates.length && !shadowed.length) console.log('\nNo route conflicts detected.');
