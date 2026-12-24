import {
  AUDIT_EVENT_INGEST_PATH,
  NOTIFICATION_EVENT_INGEST_PATH,
  WORKFLOW_EVENT_INGEST_PATH,
} from './event-transport';

/**
 * The ingest paths are a contract between this package (which sends) and three
 * services (which receive), and the contract was broken in the direction that
 * is hardest to notice: the sender pointed at a URL that had never existed.
 *
 * Every service bootstraps `setGlobalPrefix('api')` + URI versioning at `v1`,
 * so a `@Post('events')` on `@Controller('audit')` answers at
 * `/api/v1/audit/events`. The transport built `${AUDIT_SERVICE_URL}/audit/events`
 * from a base URL that carries no prefix in any config file, so every domain
 * event, every notification request and (via the same bug in
 * `AuthzAuditEmitter`) every authorization decision reached a 404. It logged a
 * warn, which reads as "the subscriber is down" rather than "we are calling the
 * wrong URL".
 *
 * This file pins the shape from the sender's side; the matching assertion on
 * the receiving side lives in each service's own controller spec, which
 * resolves the route from Nest's real metadata rather than restating a string.
 */
describe('event ingest paths', () => {
  const paths = {
    audit: AUDIT_EVENT_INGEST_PATH,
    notification: NOTIFICATION_EVENT_INGEST_PATH,
    workflow: WORKFLOW_EVENT_INGEST_PATH,
  };

  it.each(Object.entries(paths))(
    '%s ingest path carries the global prefix and version',
    (_name, path) => {
      // The exact defect: a path that starts at the controller prefix rather
      // than at the app's global prefix.
      expect(path.startsWith('/api/v1/')).toBe(true);
    },
  );

  it.each(Object.entries(paths))('%s ingest path ends at the events endpoint', (_name, path) => {
    expect(path.endsWith('/events')).toBe(true);
  });

  it('names a distinct subscriber per path', () => {
    expect(new Set(Object.values(paths)).size).toBe(3);
  });
});
