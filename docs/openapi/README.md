# Exported OpenAPI Specs

One OpenAPI 3.0 document per foundation service, generated from the live NestJS
`@nestjs/swagger` decorators (the same metadata that powers each service's
`/docs` Swagger UI).

| Service | Spec | Base path |
| --- | --- | --- |
| Identity | [identity-service.json](./identity-service.json) | `/api/v1` |
| Tenant | [tenant-service.json](./tenant-service.json) | `/api/v1` |
| Authorization | [authorization-service.json](./authorization-service.json) | `/api/v1` |
| Audit | [audit-service.json](./audit-service.json) | `/api/v1` |
| Notification | [notification-service.json](./notification-service.json) | `/api/v1` |

> Externally, all of these are reached through the **gateway** under `/api/v1`
> (e.g. `POST /api/v1/auth/login`). The gateway is a reverse proxy and does not
> re-document the services; use these per-service specs as the API reference.

## How they're generated

`npm run openapi` runs [`tools/openapi/export-all.cjs`](../../tools/openapi/export-all.cjs),
which spawns one child process per service running
[`export-one.cjs`](../../tools/openapi/export-one.cjs). Each child:

1. Sets dummy-but-valid env (so Zod config validation passes at module load).
2. Boots the compiled module with **`NestFactory.create(AppModule, { preview: true })`**
   — preview mode builds the module graph for tooling **without instantiating
   providers**, so `PrismaService.onModuleInit` / `$connect` never runs and **no
   database is required**.
3. Calls `SwaggerModule.createDocument(...)` and writes the JSON here.

```bash
npm run build      # compile services to dist/ first
npm run openapi    # regenerate all specs
```

## Viewing

Open any spec in [Swagger Editor](https://editor.swagger.io), Redocly, or run
the service locally and browse its `/docs` Swagger UI
(e.g. http://localhost:3001/docs for identity).
