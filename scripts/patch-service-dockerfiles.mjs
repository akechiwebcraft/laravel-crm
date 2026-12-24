/**
 * One-shot patcher for the 30 service Dockerfiles.
 *
 * Fixes two defects that together made every service image non-functional:
 *
 *  1. NO OPENSSL IN EITHER STAGE.
 *     `node:20-bookworm-slim` ships no libssl/libcrypto and no openssl binary.
 *     With OpenSSL undetectable at `prisma generate` time, Prisma falls back to
 *     its `debian-openssl-1.1.x` engines. Those link against libssl.so.1.1,
 *     which does not exist in the image (bookworm is OpenSSL 3.x), so BOTH the
 *     schema engine (`prisma migrate deploy`) and the query engine
 *     (libquery_engine*.so.node, used by every Prisma Client call) fail to load:
 *         error while loading shared libraries: libssl.so.1.1
 *     Installing openssl in the BUILDER stage makes `prisma generate` emit the
 *     correct `debian-openssl-3.0.x` engines; installing it in the RUNTIME
 *     stage supplies the libssl.so.3 those engines link against. Both are
 *     required — patching only one stage leaves the mismatch in place.
 *
 *  2. ROOT-OWNED node_modules UNDER `USER node`.
 *     The runtime stage copies /workspace/node_modules as root, then drops to
 *     uid 1000. docker-compose.full.yml starts each service with
 *         sh -c 'npx prisma migrate deploy ... && node dist/main.js'
 *     and the Prisma CLI needs to write /app/node_modules/@prisma/engines,
 *     which uid 1000 cannot:
 *         Can't write to /app/node_modules/@prisma/engines
 *     `COPY --chown=node:node` fixes it without giving up the non-root posture.
 *
 * Idempotent: re-running makes no further changes.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const SERVICES_DIR = 'services';

// Kept as one RUN layer, with the apt lists removed in the same layer so the
// cache metadata never lands in the published image.
const APT_OPENSSL = [
  '# Prisma engines link against libssl; node:20-bookworm-slim ships neither',
  '# libssl nor an openssl binary. Required in BOTH stages: here so',
  '# `prisma generate` detects OpenSSL 3.x and emits debian-openssl-3.0.x',
  '# engines (rather than silently falling back to 1.1.x), and in the runtime',
  '# stage so those engines can actually load.',
  'RUN apt-get update \\',
  ' && apt-get install -y --no-install-recommends openssl ca-certificates \\',
  ' && rm -rf /var/lib/apt/lists/*',
].join('\n');

const APT_OPENSSL_RUNTIME = [
  '# Supplies libssl.so.3 for the debian-openssl-3.0.x Prisma engines emitted',
  '# by the builder stage. Without it every Prisma call fails at load time.',
  'RUN apt-get update \\',
  ' && apt-get install -y --no-install-recommends openssl ca-certificates \\',
  ' && rm -rf /var/lib/apt/lists/*',
].join('\n');

const dirs = readdirSync(SERVICES_DIR).filter((d) =>
  existsSync(join(SERVICES_DIR, d, 'Dockerfile')),
);

let patched = 0;
let skipped = 0;
const problems = [];

for (const dir of dirs) {
  const file = join(SERVICES_DIR, dir, 'Dockerfile');
  const original = readFileSync(file, 'utf8');

  if (original.includes('install -y --no-install-recommends openssl')) {
    skipped += 1;
    continue;
  }

  let out = original;

  // --- 1a. openssl into the builder stage, before `npm install` ------------
  const builderAnchor = 'WORKDIR /workspace\n';
  if (!out.includes(builderAnchor)) {
    problems.push(`${dir}: builder WORKDIR anchor not found`);
    continue;
  }
  out = out.replace(builderAnchor, `${builderAnchor}${APT_OPENSSL}\n`);

  // --- 1b. openssl into the runtime stage ---------------------------------
  const runtimeAnchor = 'FROM node:20-bookworm-slim AS runtime\n';
  if (!out.includes(runtimeAnchor)) {
    problems.push(`${dir}: runtime FROM anchor not found`);
    continue;
  }
  out = out.replace(runtimeAnchor, `${runtimeAnchor}${APT_OPENSSL_RUNTIME}\n`);

  // --- 2. non-root ownership on every runtime COPY ------------------------
  // Only the runtime stage drops privileges, and only its COPYs matter; the
  // builder stage runs as root throughout.
  const before = out;
  out = out.replaceAll('COPY --from=builder ', 'COPY --chown=node:node --from=builder ');
  if (out === before) {
    problems.push(`${dir}: no runtime COPY --from=builder lines found`);
    continue;
  }

  writeFileSync(file, out, 'utf8');
  patched += 1;
}

console.log(`patched=${patched} already-ok=${skipped} total=${dirs.length}`);
if (problems.length) {
  console.log('PROBLEMS:');
  for (const p of problems) console.log(`  ${p}`);
  process.exitCode = 1;
}
