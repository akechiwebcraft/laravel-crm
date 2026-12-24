#!/usr/bin/env node
/**
 * Fails when a frontend asks for a `pageSize` larger than the service that
 * answers it will accept.
 *
 * Why this exists: the 2026-08-05 production audit found four call sites doing
 * exactly that — admin's Organizations page and Localization tenant picker
 * requesting 200 against tenant-service's `@Max(100)`, and the portal
 * dashboard's activity chart requesting 500 against audit-service's `@Max(100)`
 * and its projects widget requesting 200 against project-service's `@Max(100)`.
 * Every one of them returned HTTP 422 on **every** load, and every one was
 * wrapped in a `safe()` helper that swallowed the error and returned an empty
 * array — so the pages rendered a plausible "no data yet" empty state instead
 * of failing. The dashboard's "Audited events over the last 7 days will chart
 * here" placeholder was not an empty database; the request had never once
 * succeeded.
 *
 * Nothing catches this class: it typechecks, it lints, and it looks correct in
 * review. Only a live request reveals it. Hence a static gate.
 *
 * The caps are read from the DTOs (`@Max(n)` above a `pageSize` field) rather
 * than hard-coded, so raising a cap automatically relaxes the check.
 *
 * Usage: node scripts/check-page-sizes.mjs
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SKIP_DIRS = /^(node_modules|\.next|dist|coverage|generated|storybook-static|migrations|\.turbo|\.nx)$/;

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
    } else if (/\.(ts|tsx)$/.test(e.name) && !/\.spec\.tsx?$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

const rel = (p) => p.slice(REPO_ROOT.length + 1).split(sep).join('/');

// ── 1. What each service actually accepts ────────────────────────────────
/** service dir name -> smallest declared pageSize cap */
const caps = new Map();
for (const svc of readdirSync(join(REPO_ROOT, 'services'))) {
  const src = join(REPO_ROOT, 'services', svc, 'src');
  try {
    statSync(src);
  } catch {
    continue;
  }
  let max = null;
  for (const file of walk(src)) {
    const text = readFileSync(file, 'utf8');
    if (!text.includes('pageSize')) continue;
    const re = /@Max\((\d+)\)[\s\S]{0,80}?pageSize\??\s*:/g;
    let m;
    while ((m = re.exec(text))) {
      const v = Number(m[1]);
      if (max === null || v < max) max = v;
    }
  }
  if (max !== null) caps.set(svc, max);
}

if (caps.size === 0) {
  console.error('check-page-sizes: FAIL — parsed no pageSize caps from services/*; the DTO pattern may have changed.');
  process.exit(1);
}

const smallestCap = Math.min(...caps.values());

// ── 2. What the frontends ask for ────────────────────────────────────────
/**
 * Which service answers a given request is not statically knowable in general
 * (calls go through the BFF and the SDK), so the check is deliberately
 * conservative: anything above the smallest cap in the fleet is reported, and a
 * call site that legitimately targets a more generous service is allow-listed
 * by name below. That errs toward noise rather than silence, which is the right
 * bias for a defect class that is invisible at runtime.
 */
const ALLOWED_ABOVE_CAP = [
  // task-service declares @Max(200); the portal board loads a full sprint.
  { file: 'apps/portal/src/app/(portal)/tasks/page.tsx', maxAllowed: 200 },
];

const findings = [];
for (const app of readdirSync(join(REPO_ROOT, 'apps'))) {
  const src = join(REPO_ROOT, 'apps', app, 'src');
  try {
    statSync(src);
  } catch {
    continue;
  }
  for (const file of walk(src)) {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      const re = /pageSize['"]?\s*[:=]\s*(\d+)|pageSize=(\d+)/g;
      let m;
      while ((m = re.exec(line))) {
        const value = Number(m[1] ?? m[2]);
        if (value <= smallestCap) continue;
        const allow = ALLOWED_ABOVE_CAP.find((a) => rel(file) === a.file);
        if (allow && value <= allow.maxAllowed) continue;
        findings.push({ file: rel(file), line: i + 1, value, text: line.trim().slice(0, 100) });
      }
    });
  }
}

// ── 3. Report ────────────────────────────────────────────────────────────
console.log('Service pageSize caps (from @Max on the DTO):');
for (const [svc, max] of [...caps].sort()) console.log(`  ${svc.padEnd(28)} ${max}`);
console.log(`\nSmallest cap in the fleet: ${smallestCap}`);

if (findings.length > 0) {
  console.error(`\ncheck-page-sizes: FAIL — ${findings.length} request(s) exceed it and will return HTTP 422:\n`);
  for (const f of findings) console.error(`  ${f.file}:${f.line}  pageSize=${f.value}\n      ${f.text}`);
  console.error(
    '\nEither lower the request, raise the service DTO cap, or add the call site to ALLOWED_ABOVE_CAP\n' +
      'if the service it targets genuinely permits more.',
  );
  process.exit(1);
}

console.log(`\ncheck-page-sizes: OK — every frontend pageSize request is within the caps.`);
