// Locate the Prisma query engine for bundled serverless builds.
//
// WHY THIS EXISTS
//
// The generated client lives at `packages/db/generated/prisma`, and it finds
// its query engine binary by resolving paths against its own `__dirname` at
// runtime. That works everywhere the client is a file on disk.
//
// It is not a file on disk in production. `../generated/prisma` is a RELATIVE
// import from `packages/db/dist/index.js`, so `serverExternalPackages` — which
// matches package names — never applies to it, and Turbopack bundles the whole
// client into a `.next/server/chunks/*.js` chunk. The bundle keeps the engine
// lookup but loses the anchor it was relative to, so the client searches the
// chunk's directory and the build machine's absolute path instead:
//
//     /var/task/apps/web/generated/prisma      <- config dir, nothing there
//     /var/task/apps/web/.next/server          <- the chunk's own directory
//     /vercel/path0/packages/db/generated/prisma  <- baked in at BUILD time
//     /var/task/apps/web/.prisma/client
//     /tmp/prisma-engines
//
// The engine is none of those places. Output file tracing does ship it — it
// lands at `/var/task/packages/db/generated/prisma/`, mirroring the repo —
// the client just never looks there. The failure is invisible until runtime:
// the build is green and every database call 500s with
// "Query engine library for current platform could not be found".
//
// `PRISMA_QUERY_ENGINE_LIBRARY` is checked by `resolveEnginePath()` before any
// of that searching, so naming the file explicitly skips the broken lookup.
// We find it by walking up from cwd rather than hardcoding `/var/task`, so the
// same code is correct locally, where it just re-discovers what the client
// would have found by itself.
//
// This is NOT fixable with `outputFileTracingIncludes`: Turbopack builds return
// no `buildTraceContext`, and the include/exclude pass in
// `next/dist/build/collect-build-traces.js` iterates its entry map, so under
// the default (Turbopack) builder those globs are silently a no-op.
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Prisma names the library engine for the platform it was built for. */
const LIBRARY_SUFFIX: Record<string, string> = {
  linux: '.so.node',
  darwin: '.dylib.node',
  win32: '.dll.node',
};

/** How far up from cwd to look for the monorepo root. */
const MAX_ASCENT = 6;

function engineIn(dir: string): string | undefined {
  if (!existsSync(dir)) return undefined;
  const suffix = LIBRARY_SUFFIX[process.platform] ?? '.node';
  const file = readdirSync(dir).find(
    (name) =>
      (name.startsWith('libquery_engine-') || name.startsWith('query_engine-')) &&
      name.endsWith(suffix),
  );
  return file ? join(dir, file) : undefined;
}

/**
 * Directories the generated client could be sitting in, nearest first.
 *
 * Both spellings are checked at every level: the repo layout
 * (`packages/db/generated/prisma`) and the installed-workspace layout
 * (`node_modules/@rocketcrm/db/generated/prisma`), since npm workspaces may
 * hand either one to a consumer.
 */
function candidateDirs(): string[] {
  const dirs: string[] = [];
  let current = resolve(process.cwd());

  for (let i = 0; i < MAX_ASCENT; i += 1) {
    dirs.push(join(current, 'packages', 'db', 'generated', 'prisma'));
    dirs.push(join(current, 'node_modules', '@rocketcrm', 'db', 'generated', 'prisma'));
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }

  return dirs;
}

/**
 * Point Prisma at its query engine, if it isn't already pointed somewhere.
 *
 * Call this before constructing a `PrismaClient`. A no-op when the variable is
 * already set (an explicit operator override wins) or when no engine is found
 * — in that case the client falls back to its own search and, if that fails
 * too, reports the locations it tried, which is the more useful error.
 */
export function resolveQueryEnginePath(): string | undefined {
  if (process.env.PRISMA_QUERY_ENGINE_LIBRARY) {
    return process.env.PRISMA_QUERY_ENGINE_LIBRARY;
  }

  const candidates = candidateDirs();
  for (const dir of candidates) {
    const engine = engineIn(dir);
    if (engine) {
      process.env.PRISMA_QUERY_ENGINE_LIBRARY = engine;
      return engine;
    }
  }

  // Not fatal — say where we looked, because Prisma's own error reports a
  // different (and in a bundle, misleading) set of locations.
  console.warn(
    '[@rocketcrm/db] No Prisma query engine found. Looked in:\n  ' +
      candidates.join('\n  '),
  );
  return undefined;
}
