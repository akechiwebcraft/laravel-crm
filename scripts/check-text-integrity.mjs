/**
 * Guard against shell-escape mangling in tracked text files.
 *
 * Twice now a doc/source file has been written through a shell that ate
 * backslash escapes, leaving invisible damage: `report_schedules` became a
 * newline plus `eport_schedules` (also breaking the markdown table row it sat
 * in), `buildReportQuery` lost its `b` to a `\b` backspace byte, and a raw
 * U+0001 inside a string literal made `packages/common/src/import/import.ts`
 * read as `.join('')` — where any formatter that strips control characters
 * would have silently changed every import idempotency key.
 *
 * None of it is visible in review. All of it is trivially detectable:
 *
 *   - control bytes other than tab/LF/CR
 *   - U+FFFD replacement characters (truncated multi-byte sequences)
 *   - literal `\uXXXX` text in markdown, which is always a mangled character
 *
 * Deliberate uses are allowed via an explicit allowlist rather than by
 * loosening the rule, so each exception stays a decision someone made.
 *
 *   node scripts/check-text-integrity.mjs
 */
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const EXTENSIONS = /\.(md|ts|tsx|js|jsx|mjs|cjs|json|ya?ml|prisma|sql|sh|css|html)$/;

/**
 * Files with a legitimate reason to contain one of the flagged patterns.
 * Keyed by path, valued by the check it is exempt from, with the reason.
 */
const ALLOWLIST = new Map([
  [
    'packages/common/src/import/import.ts',
    {
      replacementChar: 'detects U+FFFD to fall back from UTF-8 to latin1 decoding',
    },
  ],
  [
    'scripts/check-text-integrity.mjs',
    {
      replacementChar: 'this file documents and searches for the character',
      literalEscape: 'this file documents the pattern it searches for',
    },
  ],
]);

function trackedFiles() {
  return execSync('git ls-files', { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 })
    .toString()
    .split('\n')
    .map((f) => f.trim())
    .filter((f) => f && EXTENSIONS.test(f));
}

/** 1-indexed line number of a byte offset, for a clickable failure message. */
function lineAt(buf, offset) {
  let line = 1;
  for (let i = 0; i < offset && i < buf.length; i += 1) {
    if (buf[i] === 0x0a) line += 1;
  }
  return line;
}

const problems = [];

for (const file of trackedFiles()) {
  let buf;
  try {
    buf = readFileSync(`${ROOT}/${file}`);
  } catch {
    continue; // deleted-but-tracked, or a submodule pointer
  }
  const exempt = ALLOWLIST.get(file) ?? {};

  for (let i = 0; i < buf.length; i += 1) {
    const b = buf[i];
    const isControl = b < 9 || b === 11 || b === 12 || (b >= 14 && b <= 31);
    if (isControl && !exempt.controlByte) {
      problems.push({
        file,
        line: lineAt(buf, i),
        detail: `control byte 0x${b.toString(16).padStart(2, '0')} — a swallowed escape, not text`,
      });
    }
  }

  const text = buf.toString('utf8');

  if (!exempt.replacementChar) {
    const idx = text.indexOf('�');
    if (idx !== -1) {
      problems.push({
        file,
        line: text.slice(0, idx).split('\n').length,
        detail: 'U+FFFD replacement character — a truncated multi-byte sequence',
      });
    }
  }

  if (file.endsWith('.md') && !exempt.literalEscape) {
    const match = /\\u[0-9a-fA-F]{4}/.exec(text);
    if (match) {
      problems.push({
        file,
        line: text.slice(0, match.index).split('\n').length,
        detail: `literal ${match[0]} in prose — write the character itself`,
      });
    }
  }
}

if (problems.length === 0) {
  console.log('Text integrity OK — no mangled escapes in tracked files.');
  process.exit(0);
}

console.error(`Text integrity: ${problems.length} problem(s) found.\n`);
for (const p of problems) {
  console.error(`  ${p.file}:${p.line}  ${p.detail}`);
}
console.error(
  '\nThese come from writing files through a shell that interprets backslash escapes.' +
    '\nRewrite the affected file with a file-write tool or a heredoc, not echo/printf.',
);
process.exit(1);
