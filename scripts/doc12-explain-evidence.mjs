/**
 * Doc 12 EXPLAIN evidence generator — seeds a representative row volume into
 * leads/audit_logs/notifications, runs EXPLAIN (ANALYZE, BUFFERS) for the
 * new sort/keyset indexes' hot queries, prints the plans, then deletes the
 * synthetic rows it inserted. One-shot, local-dev-only; not part of the
 * app boot path. Run with: node scripts/doc12-explain-evidence.mjs
 */
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const TENANT_ID = '00000000-0000-4000-8000-000000000012';
const ROW_COUNT = 5000;

async function run(label, dir, urlEnv, url, fn) {
  process.chdir(dir);
  process.env[urlEnv] = url;
  const { PrismaClient } = await import(pathToFileURL(`${dir}/generated/prisma/index.js`).href);
  const prisma = new PrismaClient();
  console.log(`\n=== ${label} ===`);
  try {
    await fn(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

const ROOT = process.cwd();

await run(
  'crm-service: leads(tenant_id, created_at)',
  `${ROOT}/services/crm-service`,
  'CRM_DATABASE_URL',
  'postgresql://postgres:1234@localhost:5432/crm',
  async (prisma) => {
    console.log(`Seeding ${ROW_COUNT} leads...`);
    const rows = Array.from({ length: ROW_COUNT }, (_, i) => ({
      id: randomUUID(),
      tenant_id: TENANT_ID,
      name: `Lead ${i}`,
      status: 'NEW',
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const batch = rows.slice(i, i + 500);
      const values = batch
        .map((r) => `('${r.id}', '${r.tenant_id}', '${r.name.replace(/'/g, "''")}', '${r.status}', now())`)
        .join(',');
      await prisma.$executeRawUnsafe(
        `INSERT INTO leads (id, tenant_id, name, status, updated_at) VALUES ${values}`,
      );
    }

    const plan = await prisma.$queryRawUnsafe(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
       SELECT * FROM leads WHERE tenant_id = '${TENANT_ID}' ORDER BY created_at DESC LIMIT 20`,
    );
    console.log(plan.map((r) => r['QUERY PLAN']).join('\n'));

    await prisma.$executeRawUnsafe(`DELETE FROM leads WHERE tenant_id = '${TENANT_ID}'`);
    console.log('Cleaned up synthetic leads.');
  },
);

await run(
  'audit-service: audit_logs(tenant_id, created_at, id) keyset',
  `${ROOT}/services/audit-service`,
  'AUDIT_DATABASE_URL',
  'postgresql://postgres:1234@localhost:5432/audit',
  async (prisma) => {
    console.log(`Seeding ${ROW_COUNT} audit logs...`);
    const rows = Array.from({ length: ROW_COUNT }, () => ({
      id: randomUUID(),
      tenant_id: TENANT_ID,
      module: 'crm',
      entity: 'lead',
      action: 'CREATE',
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const batch = rows.slice(i, i + 500);
      const values = batch
        .map((r) => `('${r.id}', '${r.tenant_id}', '${r.module}', '${r.entity}', '${r.action}')`)
        .join(',');
      await prisma.$executeRawUnsafe(
        `INSERT INTO audit_logs (id, tenant_id, module, entity, action) VALUES ${values}`,
      );
    }

    // Mid-list keyset cursor: page N boundary, not the first page (that's the
    // interesting case for a keyset index — first-page-only would look the
    // same on any index).
    const boundary = await prisma.$queryRawUnsafe(
      `SELECT created_at, id FROM audit_logs WHERE tenant_id = '${TENANT_ID}'
       ORDER BY created_at DESC, id DESC OFFSET 2500 LIMIT 1`,
    );
    const b = boundary[0];
    const plan = await prisma.$queryRawUnsafe(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
       SELECT * FROM audit_logs
       WHERE tenant_id = '${TENANT_ID}'
         AND (created_at < '${b.created_at.toISOString()}'
              OR (created_at = '${b.created_at.toISOString()}' AND id < '${b.id}'))
       ORDER BY created_at DESC, id DESC LIMIT 51`,
    );
    console.log(plan.map((r) => r['QUERY PLAN']).join('\n'));

    await prisma.$executeRawUnsafe(`DELETE FROM audit_logs WHERE tenant_id = '${TENANT_ID}'`);
    console.log('Cleaned up synthetic audit logs.');
  },
);

await run(
  'notification-service: notifications(tenant_id, created_at, id) keyset',
  `${ROOT}/services/notification-service`,
  'NOTIFICATION_DATABASE_URL',
  'postgresql://postgres:1234@localhost:5432/notification',
  async (prisma) => {
    console.log(`Seeding ${ROW_COUNT} notifications...`);
    const rows = Array.from({ length: ROW_COUNT }, () => ({
      id: randomUUID(),
      tenant_id: TENANT_ID,
      channel: 'IN_APP',
      body: 'synthetic',
      status: 'SENT',
    }));
    for (let i = 0; i < rows.length; i += 500) {
      const batch = rows.slice(i, i + 500);
      const values = batch
        .map((r) => `('${r.id}', '${r.tenant_id}', '${r.channel}', '${r.body}', '${r.status}', now())`)
        .join(',');
      await prisma.$executeRawUnsafe(
        `INSERT INTO notifications (id, tenant_id, channel, body, status, updated_at) VALUES ${values}`,
      );
    }

    const boundary = await prisma.$queryRawUnsafe(
      `SELECT created_at, id FROM notifications WHERE tenant_id = '${TENANT_ID}'
       ORDER BY created_at DESC, id DESC OFFSET 2500 LIMIT 1`,
    );
    const b = boundary[0];
    const plan = await prisma.$queryRawUnsafe(
      `EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
       SELECT * FROM notifications
       WHERE tenant_id = '${TENANT_ID}'
         AND (created_at < '${b.created_at.toISOString()}'
              OR (created_at = '${b.created_at.toISOString()}' AND id < '${b.id}'))
       ORDER BY created_at DESC, id DESC LIMIT 51`,
    );
    console.log(plan.map((r) => r['QUERY PLAN']).join('\n'));

    await prisma.$executeRawUnsafe(`DELETE FROM notifications WHERE tenant_id = '${TENANT_ID}'`);
    console.log('Cleaned up synthetic notifications.');
  },
);

console.log('\nDone.');
