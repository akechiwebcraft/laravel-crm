/**
 * OpenAPI exporter — orchestrator.
 *
 * Runs export-one.cjs once per service in its OWN child process (so each
 * service's generated Prisma client / module state stays isolated) and writes
 * one spec per service to docs/openapi/. Requires the services to be built
 * first (`npm run build`) — it reads each service's dist/app.module.js.
 *
 *   node tools/openapi/export-all.cjs
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const WORKER = path.join(__dirname, 'export-one.cjs');
const OUT_DIR = path.join(ROOT, 'docs', 'openapi');

const SERVICES = [
  {
    name: 'identity-service',
    title: 'AKechi CRM — Identity Service',
    description: 'Authentication, sessions, MFA, and API tokens.',
  },
  {
    name: 'tenant-service',
    title: 'AKechi CRM — Tenant Service',
    description:
      'Tenant management, resolution, settings, branding, features, and subscriptions.',
  },
  {
    name: 'authorization-service',
    title: 'AKechi CRM — Authorization Service',
    description:
      'RBAC: permission catalog, per-tenant roles, assignments, and the permission engine.',
  },
  {
    name: 'audit-service',
    title: 'AKechi CRM — Audit Service',
    description:
      'Immutable audit trail: action logs, field-level changes, login history, and event ingestion.',
  },
  {
    name: 'notification-service',
    title: 'AKechi CRM — Notification Service',
    description:
      'Channel-agnostic notifications: templates, queued delivery, retries, dead-letter, history, read status.',
  },
];

let failures = 0;
for (const svc of SERVICES) {
  const serviceDir = path.join(ROOT, 'services', svc.name);
  const outFile = path.join(OUT_DIR, `${svc.name}.json`);
  console.log(`• ${svc.name}`);
  const result = spawnSync(process.execPath, [WORKER], {
    cwd: serviceDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      SERVICE_DIR: serviceDir,
      OUT_FILE: outFile,
      DOC_TITLE: svc.title,
      DOC_DESCRIPTION: svc.description,
    },
  });
  if (result.status !== 0) failures++;
}

if (failures) {
  console.error(`\n${failures} service(s) failed. Did you run \`npm run build\` first?`);
  process.exit(1);
}
console.log(`\nExported ${SERVICES.length} OpenAPI specs to docs/openapi/.`);
