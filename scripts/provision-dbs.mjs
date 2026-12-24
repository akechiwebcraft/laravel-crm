// Provision the local Postgres for AKechi CRM (no psql/pg required).
//
// Connects to the admin DB with the local superuser, then ensures the
// `rocketcrm` login role and one database per service exist. Safe to re-run —
// "already exists" errors are ignored. Uses a service's generated Prisma client
// purely as a Postgres driver (datasource URL overridden at runtime).
//
// Usage:  node scripts/provision-dbs.mjs
// Env override (optional):  ADMIN_DATABASE_URL=postgresql://postgres:1234@localhost:5432/postgres

import { PrismaClient } from '../services/project-service/generated/prisma/index.js';

const ADMIN_URL =
  process.env.ADMIN_DATABASE_URL ?? 'postgresql://postgres:1234@localhost:5432/postgres';

// One database per service (all 22). "authorization" is a reserved word — handled below.
// Names must match the *_DATABASE_URL entries in .env / .env.example exactly.
const DATABASES = ['identity', 'tenant', 'authorization', 'audit', 'notification', 'project', 'timesheet', 'sales', 'wbs', 'employee', 'task', 'talentory', 'help', 'search', 'assistant', 'crm', 'billing', 'featureflags', 'apimgmt', 'releases', 'knowledgebase', 'ops', 'metadata', 'workflow', 'reporting',
  // Doc 29 — HRMS track databases
  'leave', 'attendance', 'performance', 'recruitment', 'workplace', 'payroll'];

const prisma = new PrismaClient({ datasources: { db: { url: ADMIN_URL } } });

function ident(name) {
  // Always double-quote identifiers so reserved words (authorization) are valid.
  return '"' + name.replace(/"/g, '""') + '"';
}

async function run(label, sql) {
  try {
    await prisma.$executeRawUnsafe(sql);
    console.log(`  ✓ ${label}`);
  } catch (err) {
    const msg = String(err?.message ?? err);
    if (/already exists/i.test(msg)) {
      console.log(`  • ${label} (already exists)`);
    } else {
      console.error(`  ✗ ${label}: ${msg.split('\n')[0]}`);
      throw err;
    }
  }
}

async function main() {
  console.log(`Provisioning on ${ADMIN_URL.replace(/:[^:@/]*@/, ':****@')}`);

  await run("role rocketcrm", "CREATE ROLE rocketcrm LOGIN PASSWORD 'rocketcrm' CREATEDB");

  for (const db of DATABASES) {
    await run(`database ${db}`, `CREATE DATABASE ${ident(db)} OWNER rocketcrm`);
  }

  console.log('Done.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
