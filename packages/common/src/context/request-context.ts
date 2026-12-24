import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Per-request ambient context, propagated via AsyncLocalStorage so any layer
 * (logger, repositories, audit emitter) can read the correlation id, tenant,
 * and authenticated user without threading them through every call.
 */
export interface RequestContextStore {
  correlationId: string;
  tenantId?: string;
  userId?: string;
  ip?: string;
  userAgent?: string;
  /** HTTP method, e.g. "GET" — for log enrichment (doc 09). */
  method?: string;
  /** Request path, e.g. "/api/v1/projects/123" — for log enrichment (doc 09). */
  route?: string;
  /** Doc 20 — the `x-restore-of` header, when this request is a restore mutation. */
  restoreOf?: string;
  /**
   * Doc 24 — the `x-workflow-actor` header: the id of the workflow instance
   * making this call. Present only on workflow-service's own internal action
   * calls, which is how the legacy-approval freeze avoids blocking the
   * workflow that is doing the approving.
   */
  workflowActor?: string;
}

const storage = new AsyncLocalStorage<RequestContextStore>();

export const RequestContext = {
  /** Run `fn` with the given context bound for the duration of the async call. */
  run<T>(store: RequestContextStore, fn: () => T): T {
    return storage.run(store, fn);
  },

  /** Returns the active store, or undefined when called outside a request. */
  get(): RequestContextStore | undefined {
    return storage.getStore();
  },

  get correlationId(): string | undefined {
    return storage.getStore()?.correlationId;
  },

  get tenantId(): string | undefined {
    return storage.getStore()?.tenantId;
  },

  get userId(): string | undefined {
    return storage.getStore()?.userId;
  },

  get restoreOf(): string | undefined {
    return storage.getStore()?.restoreOf;
  },

  get workflowActor(): string | undefined {
    return storage.getStore()?.workflowActor;
  },

  /** Mutate a field on the active store (e.g. set tenant after resolution). */
  set<K extends keyof RequestContextStore>(key: K, value: RequestContextStore[K]): void {
    const store = storage.getStore();
    if (store) {
      store[key] = value;
    }
  },
};
