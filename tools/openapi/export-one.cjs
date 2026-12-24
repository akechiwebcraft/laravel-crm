/**
 * OpenAPI exporter — single service worker.
 *
 * Generates a service's OpenAPI 3 document WITHOUT a database or network: it
 * boots the compiled Nest module in preview mode (NestFactory `preview: true`
 * builds the module graph for tooling without instantiating providers, so
 * PrismaService.onModuleInit / $connect never runs), then asks SwaggerModule to
 * scan the controllers' route metadata.
 *
 * Invoked once per service by export-all.cjs. Inputs via env:
 *   SERVICE_DIR  absolute path to the service (must contain dist/app.module.js)
 *   OUT_FILE     absolute path to write the JSON spec
 *   DOC_TITLE / DOC_DESCRIPTION  Swagger metadata (mirrors the service main.ts)
 */
const fs = require('node:fs');
const path = require('node:path');

// Dummy-but-valid env covering every service's Zod schema. None of it is used
// to connect anywhere — it only has to pass config validation at module load.
const DUMMY_ENV = {
  NODE_ENV: 'production',
  LOG_LEVEL: 'error',
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  JWT_REFRESH_SECRET: 'b'.repeat(40),
  JWT_ISSUER: 'rocketcrm',
  JWT_AUDIENCE: 'rocketcrm-clients',
  CORS_ORIGINS: 'http://localhost:3000',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  NOTIFICATION_DRIVER: 'sync',
  IDENTITY_SERVICE_PORT: '3001',
  TENANT_SERVICE_PORT: '3002',
  AUTHORIZATION_SERVICE_PORT: '3003',
  AUDIT_SERVICE_PORT: '3004',
  NOTIFICATION_SERVICE_PORT: '3005',
  IDENTITY_DATABASE_URL: 'postgresql://u:p@localhost:5432/identity?schema=public',
  TENANT_DATABASE_URL: 'postgresql://u:p@localhost:5432/tenant?schema=public',
  AUTHORIZATION_DATABASE_URL: 'postgresql://u:p@localhost:5432/authorization?schema=public',
  AUDIT_DATABASE_URL: 'postgresql://u:p@localhost:5432/audit?schema=public',
  NOTIFICATION_DATABASE_URL: 'postgresql://u:p@localhost:5432/notification?schema=public',
};
for (const [k, v] of Object.entries(DUMMY_ENV)) {
  if (process.env[k] === undefined) process.env[k] = v;
}

async function main() {
  const serviceDir = process.env.SERVICE_DIR;
  const outFile = process.env.OUT_FILE;
  const title = process.env.DOC_TITLE || 'AKechi CRM Service';
  const description = process.env.DOC_DESCRIPTION || '';

  const { NestFactory } = require('@nestjs/core');
  const { DocumentBuilder, SwaggerModule } = require('@nestjs/swagger');
  const { AppModule } = require(path.join(serviceDir, 'dist', 'app.module.js'));

  const app = await NestFactory.create(AppModule, { preview: true, logger: false });
  const config = new DocumentBuilder()
    .setTitle(title)
    .setDescription(description)
    .setVersion('1.0')
    .addBearerAuth()
    .addServer('/api/v1')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  await app.close();

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(document, null, 2) + '\n');

  const pathCount = Object.keys(document.paths || {}).length;
  const schemaCount = Object.keys(document.components?.schemas || {}).length;
  console.log(`  ${pathCount} paths, ${schemaCount} schemas → ${path.relative(process.cwd(), outFile)}`);
}

main().catch((err) => {
  console.error(`  FAILED: ${err.message}`);
  process.exit(1);
});
