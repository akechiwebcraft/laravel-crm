#!/usr/bin/env node
/**
 * check-field-writers — every Prisma field a service *reads* must be a field
 * something can *write*.
 *
 * This generalises P0-45. `HelpTicket.assigneeId` was read in exactly one
 * place (`addComment` chose the reply-notification recipient from it) and
 * written nowhere: no DTO exposed it, no `data:` block set it. The column was
 * null on every row that ever existed, so the notification branch silently
 * resolved to "nobody" and every customer reply reached no one. Nothing
 * failed, and the spec covering it seeded the field straight into its
 * fixture — so it asserted behaviour against a state the code could not
 * produce, and passed forever.
 *
 * The same shape has now accounted for nine findings in this audit, so it is
 * worth a gate rather than another manual sweep.
 *
 * **What this does and does not guarantee.** It catches a field with *no
 * writer anywhere* — no DTO property, no object-literal assignment, no seed.
 * That is exactly the P0-45 signature and the one that has recurred. It does
 * NOT prove a field is reachable from an API: a DTO property alone satisfies
 * it, so a field declared in a DTO but never threaded into the `data:` block
 * would still pass. Tightening that would mean dropping DTO declarations as
 * write evidence, which then misfires on every field written through a
 * `data: { ...dto }` spread — common in these services. Verified by planting:
 * deleting only the `data:` assignments does not trip this check; deleting
 * the DTO properties as well does.
 *
 * **Parsed, not grepped.** The first version of this script used regexes and
 * was worse than useless: it read `this.logger.error(...)` as a read of an
 * `error` column, missed `data: { checkOut, workMinutes }` shorthand writes,
 * missed `title!: string` DTO declarations, and — worst — stripped `//`
 * comments before string literals, so a URL inside `'http://host'` left an
 * unclosed quote that swallowed real code and changed the findings between
 * runs. Every one of those produced a confident, wrong report. The TypeScript
 * AST answers all of it exactly, so that is what this uses.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(import.meta.dirname, '..');
const SERVICES = path.join(ROOT, 'services');

/**
 * Fields no service writes by hand — the database or Prisma sets them. Each
 * needs a reason; an unexplained entry is how a real finding gets silenced.
 */
const ALLOWED = new Map([
  ['id', 'primary key — @default(uuid())'],
  ['createdAt', '@default(now())'],
  ['updatedAt', '@updatedAt'],
]);

/** `model X { ... }` → field names, from a schema file. */
function modelFields(schemaSrc) {
  const fields = new Map();
  const modelRe = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm;
  let m;
  while ((m = modelRe.exec(schemaSrc))) {
    const [, model, body] = m;
    for (const line of body.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('/') || trimmed.startsWith('@@')) continue;
      const nameMatch = /^(\w+)\s+(\S+)/.exec(trimmed);
      if (!nameMatch) continue;
      const [, field, rawType] = nameMatch;
      const type = rawType.replace(/[[\]?]/g, '');
      // Relation navigations are not scalar assignments — skip fields whose
      // type names another model in this schema.
      if (new RegExp(`^model\\s+${type}\\s*\\{`, 'm').test(schemaSrc)) continue;
      if (!fields.has(field)) fields.set(field, new Set());
      fields.get(field).add(model);
    }
  }
  return fields;
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', 'prisma-client'].includes(entry.name)) continue;
      walk(full, out);
    } else if (entry.name.endsWith('.ts')) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Walk a file's AST collecting property names that are written and read.
 *
 * Writes: `{ field: value }`, `{ field }` shorthand, and `field!: T` class
 * declarations (a DTO property is how a value reaches a `data:` block).
 * Reads:  `expr.field`, except when it is the callee of a call — `x.foo()`
 *         invokes a method and says nothing about a column.
 */
function collect(file, writes, reads) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

  const visit = (node) => {
    if (ts.isPropertyAssignment(node) && (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name))) {
      writes.add(node.name.text);
    } else if (ts.isShorthandPropertyAssignment(node)) {
      writes.add(node.name.text);
    } else if (ts.isPropertyDeclaration(node) && ts.isIdentifier(node.name)) {
      writes.add(node.name.text);
    } else if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.name)) {
      const isCallee = node.parent && ts.isCallExpression(node.parent) && node.parent.expression === node;
      if (!isCallee) reads.add(node.name.text);
    }
    ts.forEachChild(node, visit);
  };

  ts.forEachChild(source, visit);
}

const findings = [];
let scannedServices = 0;
let scannedFields = 0;

for (const service of fs.readdirSync(SERVICES)) {
  const schemaPath = path.join(SERVICES, service, 'prisma', 'schema.prisma');
  const srcDir = path.join(SERVICES, service, 'src');
  if (!fs.existsSync(schemaPath) || !fs.existsSync(srcDir)) continue;
  scannedServices += 1;

  const fields = modelFields(fs.readFileSync(schemaPath, 'utf8'));

  // Specs are excluded from *write* evidence on purpose: a fixture assigning
  // a field is exactly the false comfort P0-45 ran on for months.
  const prodFiles = walk(srcDir).filter((f) => !f.endsWith('.spec.ts'));
  const seedPath = path.join(SERVICES, service, 'prisma', 'seed.ts');

  const writes = new Set();
  const reads = new Set();
  for (const file of prodFiles) collect(file, writes, reads);
  if (fs.existsSync(seedPath)) {
    // Seeds legitimately populate reference data, so they count as writers —
    // but never as readers.
    collect(seedPath, writes, new Set());
  }

  for (const [field, models] of fields) {
    if (ALLOWED.has(field)) continue;
    scannedFields += 1;
    if (!reads.has(field)) continue; // unused is dead weight, not a silent bug
    if (writes.has(field)) continue;
    findings.push({ service, field, models: [...models].join(', ') });
  }
}

console.log(`Services scanned       : ${scannedServices}`);
console.log(`Schema fields checked  : ${scannedFields}`);

if (findings.length > 0) {
  console.error('\nFields read by code but written by nothing — the reader sees a value nothing can set:');
  for (const f of findings) {
    console.error(`  ${f.service.padEnd(24)} ${f.field.padEnd(22)} (${f.models})`);
  }
  console.error(
    '\ncheck-field-writers: FAIL — give each field a writer (a DTO property and a `data:` assignment),\n' +
      'or delete the reader. If it is genuinely written elsewhere, add it to ALLOWED with a reason.',
  );
  process.exit(1);
}

console.log('\ncheck-field-writers: OK — every field a service reads is a field something can write.');
