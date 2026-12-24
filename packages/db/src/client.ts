// Next.js-safe PrismaClient singleton for the consolidated @rocketcrm/db schema.
//
// Next.js dev mode hot-reloads modules on every file save, which would create a
// fresh PrismaClient (and a fresh DB connection pool) on every reload without
// this guard. Stashing the instance on `globalThis` survives the module reload
// and reuses the same client/connection pool across HMR cycles in development;
// in production each serverless invocation gets its own module scope, so the
// guard is a no-op there (and we deliberately don't pollute globalThis).
import { PrismaClient } from '../generated/prisma';
import { resolveQueryEnginePath } from './engine-path';

// Must run before the client is constructed: in a bundled serverless build the
// client cannot find its own query engine. See engine-path.ts for the why.
resolveQueryEnginePath();

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
