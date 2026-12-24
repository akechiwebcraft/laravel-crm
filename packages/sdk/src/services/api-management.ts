/**
 * API Management client — API clients (applications/integrations) and their API
 * keys. Maps to the gateway `apiManagement` upstream (`/api-management/*`).
 * Secrets are never returned except the one-time plaintext `key` on
 * create/rotate; lists and reads are always masked.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  ApiClientApp,
  ApiClientInput,
  ApiClientListQuery,
  ApiKey,
  ApiKeyInput,
  ApiKeyListQuery,
  ApiKeyWithSecret,
  CreateWebhookEndpointInput,
  UpdateWebhookEndpointInput,
  WebhookDelivery,
  WebhookEndpoint,
  WebhookEndpointWithSecret,
} from './models';
import { buildQuery } from './query';

export class ApiManagementService {
  constructor(private readonly client: ApiClient) {}

  // ── Clients ──
  listClients(query?: ApiClientListQuery): Promise<ApiResponse<{ items: ApiClientApp[] }>> {
    return this.client.get<{ items: ApiClientApp[] }>(`/api-management/clients${buildQuery(query)}`);
  }

  getClient(id: string): Promise<ApiResponse<ApiClientApp>> {
    return this.client.get<ApiClientApp>(`/api-management/clients/${encodeURIComponent(id)}`);
  }

  createClient(input: ApiClientInput): Promise<ApiResponse<ApiClientApp>> {
    return this.client.post<ApiClientApp>('/api-management/clients', input);
  }

  updateClient(id: string, input: Partial<ApiClientInput> & { status?: string }): Promise<ApiResponse<ApiClientApp>> {
    return this.client.patch<ApiClientApp>(`/api-management/clients/${encodeURIComponent(id)}`, input);
  }

  suspendClient(id: string): Promise<ApiResponse<ApiClientApp>> {
    return this.client.post<ApiClientApp>(`/api-management/clients/${encodeURIComponent(id)}/suspend`, {});
  }

  clientKeys(id: string): Promise<ApiResponse<ApiKey[]>> {
    return this.client.get<ApiKey[]>(`/api-management/clients/${encodeURIComponent(id)}/keys`);
  }

  deleteClient(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/api-management/clients/${encodeURIComponent(id)}`);
  }

  // ── Keys ──
  listKeys(query?: ApiKeyListQuery): Promise<ApiResponse<{ items: ApiKey[] }>> {
    return this.client.get<{ items: ApiKey[] }>(`/api-management/keys${buildQuery(query)}`);
  }

  getKey(id: string): Promise<ApiResponse<ApiKey>> {
    return this.client.get<ApiKey>(`/api-management/keys/${encodeURIComponent(id)}`);
  }

  /** Create a key — the response carries the plaintext secret exactly once. */
  createKey(input: ApiKeyInput): Promise<ApiResponse<ApiKeyWithSecret>> {
    return this.client.post<ApiKeyWithSecret>('/api-management/keys', input);
  }

  revokeKey(id: string): Promise<ApiResponse<ApiKey>> {
    return this.client.post<ApiKey>(`/api-management/keys/${encodeURIComponent(id)}/revoke`, {});
  }

  /** Rotate a key — revokes it and returns a fresh key (with its one-time secret). */
  rotateKey(id: string): Promise<ApiResponse<ApiKeyWithSecret>> {
    return this.client.post<ApiKeyWithSecret>(`/api-management/keys/${encodeURIComponent(id)}/rotate`, {});
  }

  // ── Webhooks ──

  listWebhookEndpoints(): Promise<ApiResponse<{ items: WebhookEndpoint[] }>> {
    return this.client.get<{ items: WebhookEndpoint[] }>('/api-management/webhooks');
  }

  createWebhookEndpoint(input: CreateWebhookEndpointInput): Promise<ApiResponse<WebhookEndpointWithSecret>> {
    return this.client.post<WebhookEndpointWithSecret>('/api-management/webhooks', input);
  }

  getWebhookEndpoint(id: string): Promise<ApiResponse<WebhookEndpoint>> {
    return this.client.get<WebhookEndpoint>(`/api-management/webhooks/${encodeURIComponent(id)}`);
  }

  updateWebhookEndpoint(id: string, input: UpdateWebhookEndpointInput): Promise<ApiResponse<WebhookEndpoint>> {
    return this.client.patch<WebhookEndpoint>(`/api-management/webhooks/${encodeURIComponent(id)}`, input);
  }

  deleteWebhookEndpoint(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/api-management/webhooks/${encodeURIComponent(id)}`);
  }

  testWebhookEndpoint(id: string): Promise<ApiResponse<unknown>> {
    return this.client.post<unknown>(`/api-management/webhooks/${encodeURIComponent(id)}/test`, {});
  }

  listWebhookDeliveries(endpointId: string, query?: { page?: number; pageSize?: number }): Promise<ApiResponse<{ items: WebhookDelivery[] }>> {
    return this.client.get<{ items: WebhookDelivery[] }>(`/api-management/webhooks/${encodeURIComponent(endpointId)}/deliveries${buildQuery(query)}`);
  }

  redeliverWebhook(deliveryId: string): Promise<ApiResponse<unknown>> {
    return this.client.post<unknown>(`/api-management/webhooks/deliveries/${encodeURIComponent(deliveryId)}/redeliver`, {});
  }

  listSubscribableEvents(): Promise<ApiResponse<{ events: string[] }>> {
    return this.client.get<{ events: string[] }>('/api-management/webhooks/events');
  }

  // ── OpenAPI specs ──

  listOpenApiServices(): Promise<ApiResponse<{ services: string[] }>> {
    return this.client.get<{ services: string[] }>('/api-management/openapi/services');
  }

  getOpenApiSpec(service: string): Promise<ApiResponse<unknown>> {
    return this.client.get<unknown>(`/api-management/openapi/${encodeURIComponent(service)}`);
  }
}
