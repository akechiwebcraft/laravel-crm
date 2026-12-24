#!/usr/bin/env node
/**
 * One-time codemod: point all 30 services' `EventPublisher` at the shared
 * delivery transport instead of dropping the event into a log line.
 *
 * This is mechanical and identical across 30 files, which is exactly the shape
 * that invites a sloppy `sed` — and a mangled source file has bitten this repo
 * before. So it refuses to guess: every file must contain both target strings
 * verbatim, and if a single one does not, nothing is written at all. Run
 * `git diff` afterwards; the whole change should be two lines per file.
 *
 * Idempotent — re-running after a successful pass reports 30 already-wired.
 *
 * Usage: node scripts/wire-event-transport.mjs [--check]
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CHECK_ONLY = process.argv.includes('--check');

const OLD_IMPORT = "import { RequestContext } from '@rocketcrm/common';";
const NEW_IMPORT = "import { RequestContext, deliverIntegrationEvent } from '@rocketcrm/common';";
const OLD_LOG = 'this.logger.log(`event.published ${JSON.stringify(event)}`);';
// Fire-and-forget, matching AuthzAuditEmitter: `deliverIntegrationEvent` never
// rejects, so `void` cannot produce an unhandled rejection (the P1-8 failure
// mode), and a slow audit-service cannot add latency to a business mutation
// (the P1-10 failure mode).
const NEW_LOG = 'void deliverIntegrationEvent(event, this.logger);';
// The TODO is now answered by the transport's own header comment.
const OLD_TODO = '    // TODO: replace with Azure Service Bus publish / outbox insert.\n';

const files = readdirSync(join(REPO_ROOT, 'services'))
  .map((svc) => join(REPO_ROOT, 'services', svc, 'src/events/event-publisher.ts'))
  .filter((p) => existsSync(p));

const planned = [];
const alreadyWired = [];
const problems = [];

for (const file of files) {
  const text = readFileSync(file, 'utf8');
  if (text.includes(NEW_IMPORT) && text.includes(NEW_LOG)) {
    alreadyWired.push(file);
    continue;
  }
  if (!text.includes(OLD_IMPORT)) {
    problems.push(`${file}: expected import line not found`);
    continue;
  }
  if (!text.includes(OLD_LOG)) {
    problems.push(`${file}: expected log line not found`);
    continue;
  }
  if (text.split(OLD_LOG).length - 1 !== 1) {
    problems.push(`${file}: log line appears more than once — refusing to guess`);
    continue;
  }
  const next = text
    .replace(OLD_IMPORT, NEW_IMPORT)
    .replace(OLD_TODO, '')
    .replace(OLD_LOG, NEW_LOG);
  planned.push({ file, next });
}

if (problems.length > 0) {
  console.error(`wire-event-transport: ABORTED — ${problems.length} file(s) did not match:\n`);
  for (const p of problems) console.error(`  ${p.slice(REPO_ROOT.length + 1)}`);
  console.error('\nNothing was written. Inspect those files and adjust the codemod.');
  process.exit(1);
}

console.log(`Found ${files.length} EventPublisher file(s): ${planned.length} to wire, ${alreadyWired.length} already wired.`);

if (CHECK_ONLY) {
  console.log('--check: no files written.');
  process.exit(0);
}

for (const { file, next } of planned) writeFileSync(file, next, 'utf8');
console.log(`wire-event-transport: wrote ${planned.length} file(s). Verify with \`git diff --stat services\`.`);
