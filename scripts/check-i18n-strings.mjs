#!/usr/bin/env node
/**
 * Doc 21 i18n ratchet — NOT a full-repo lint gate. Only a hand-picked list of
 * files this doc actually migrated to next-intl (`MIGRATED_FILES` below) are
 * scanned for backslid hardcoded JSX text; everything else in the three
 * frontends is untouched by this script on purpose.
 *
 * Why not a real ESLint rule: this repo has no custom-ESLint-plugin
 * precedent (`.eslintrc.json` is legacy-format, `@typescript-eslint` only —
 * see docs 04/09/14 for the equivalent "standalone tools/ or scripts/ script,
 * not a new lint plugin" pattern used for every prior CI guard in this repo).
 * This follows the same shape: a plain Node script, wired into CI as its own
 * step, easy to extend with more files as more of the app gets migrated.
 *
 * Detection is a heuristic, not a real JSX/AST i18n-completeness checker: it
 * flags a literal run of letters sitting directly between JSX tags
 * (`>Some Text<`) that isn't produced by `{t(...)}`/`{...}` interpolation.
 * False positives exist (e.g. a literal that's genuinely fine, like an icon's
 * `aria-hidden` sibling text) — annotate the line with `// i18n-allow` to
 * suppress a specific match rather than disabling the whole file.
 *
 * Usage: node scripts/check-i18n-strings.mjs
 *   Exits 1 and prints every flagged file:line if new literal text appears
 *   in a migrated file since it was migrated.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

// The doc 21 migrated slice: shell chrome (user menus) + one full vertical
// module per app (portal CRM/Leads, admin Tenants, admin Localization, and
// the shared @rocketcrm/ui pagination/data-table/locale-switcher patterns).
// Add a file here in the SAME change that migrates it to next-intl.
const MIGRATED_FILES = [
  'apps/portal/src/components/shell/user-menu.tsx',
  'apps/portal/src/app/(portal)/leads/page.tsx',
  'apps/portal/src/components/crm/lead-table.tsx',
  'apps/portal/src/components/crm/lead-create-dialog.tsx',
  'apps/admin/src/components/shell/user-menu.tsx',
  'apps/admin/src/app/(admin)/tenants/page.tsx',
  'apps/admin/src/components/admin/tenant-table.tsx',
  'apps/customer/src/components/shell/user-menu.tsx',
  'apps/customer/src/app/(app)/support/page.tsx',
];

// A run of 2+ word characters containing at least one letter, i.e. "words"
// rather than bare punctuation/numbers/whitespace/icons.
const TEXT_RUN_RE = />\s*([A-Za-z][A-Za-z' .,!?…-]{2,})\s*</g;

// Lines that are structurally not user-facing copy even though they match
// the text-run shape (JSX comments, import paths, className strings already
// excluded by only matching `>...<` gap content, not attribute values).
const ALLOW_MARKER = 'i18n-allow';

function scanFile(relPath) {
  const abs = join(REPO_ROOT, relPath);
  let source;
  try {
    source = readFileSync(abs, 'utf8');
  } catch {
    return [`  MISSING   ${relPath} — listed in MIGRATED_FILES but not found on disk`];
  }

  const lines = source.split('\n');
  const findings = [];
  lines.forEach((line, idx) => {
    if (line.includes(ALLOW_MARKER)) return;
    // Skip lines that are themselves inside a template/i18n call context —
    // best-effort: only look at lines that look like plain JSX children.
    let match;
    const re = new RegExp(TEXT_RUN_RE);
    while ((match = re.exec(line))) {
      const text = match[1].trim();
      if (!text) continue;
      // Ignore pure aria/roles boilerplate and single words that are almost
      // certainly not translatable copy (e.g. a lone "&" or bullet char).
      if (/^[0-9\s.,!?-]*$/.test(text)) continue;
      findings.push(`  ${relPath}:${idx + 1}  >${text}<`);
    }
  });
  return findings;
}

let allFindings = [];
for (const file of MIGRATED_FILES) {
  allFindings = allFindings.concat(scanFile(file));
}

if (allFindings.length > 0) {
  console.error('check-i18n-strings: hardcoded literal text found in migrated files:\n');
  console.error(allFindings.join('\n'));
  console.error(
    '\nMove this string into the app messages/en.json catalog (+ the tenant-service base-catalog.ts key) ' +
      'and read it via useTranslations()/getTranslations(), or annotate the line with `// i18n-allow` if it is ' +
      'genuinely not user-facing copy.',
  );
  process.exit(1);
}

console.log(`check-i18n-strings: OK — ${MIGRATED_FILES.length} migrated file(s) clean of new literal strings.`);
