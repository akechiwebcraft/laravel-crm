/**
 * Assistant Service client — the AI assistant (Step 24): a chat completion
 * endpoint plus tool hints (project summary, task generator, email writer,
 * meeting summary, smart search). Maps to the gateway `assistant` upstream
 * (`/assistant/chat`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type { AssistantReply, AssistantRequest, SearchResults } from './models';

export class AssistantService {
  constructor(private readonly client: ApiClient) {}

  chat(body: AssistantRequest): Promise<ApiResponse<AssistantReply>> {
    return this.client.post<AssistantReply>('/assistant/chat', body);
  }

  /** Natural-language ("smart") search powered by the assistant. */
  smartSearch(q: string): Promise<ApiResponse<SearchResults>> {
    return this.client.post<SearchResults>('/assistant/search', { q });
  }

  // ── Configuration ────────────────────────────────────────────────────────
  // Read on the chat path, so a change here changes what the assistant does.
  // Deliberately no API-key surface: keys are deployment secrets, never stored
  // per tenant in a database an admin UI can read back.

  getAssistantSettings(): Promise<ApiResponse<AssistantSettingsResponse>> {
    return this.client.get<AssistantSettingsResponse>('/assistant/settings');
  }

  setAssistantSetting(key: string, value: unknown): Promise<ApiResponse<AssistantSettingsResponse>> {
    return this.client.put<AssistantSettingsResponse>(`/assistant/settings/${encodeURIComponent(key)}`, { value });
  }

  resetAssistantSetting(key: string): Promise<ApiResponse<AssistantSettingsResponse>> {
    return this.client.del<AssistantSettingsResponse>(`/assistant/settings/${encodeURIComponent(key)}`);
  }

  listAssistantPrompts(): Promise<ApiResponse<{ items: AssistantPromptTemplate[] }>> {
    return this.client.get<{ items: AssistantPromptTemplate[] }>('/assistant/settings/prompts');
  }

  upsertAssistantPrompt(tool: string, template: string): Promise<ApiResponse<AssistantPromptTemplate>> {
    return this.client.put<AssistantPromptTemplate>(
      `/assistant/settings/prompts/${encodeURIComponent(tool)}`,
      { template },
    );
  }

  deleteAssistantPrompt(tool: string): Promise<ApiResponse<{ success: boolean }>> {
    return this.client.del<{ success: boolean }>(`/assistant/settings/prompts/${encodeURIComponent(tool)}`);
  }
}

export interface ResolvedAssistantSettings {
  model: string;
  systemPrompt: string | null;
  maxTokens: number | null;
  temperature: number | null;
  enabled: boolean;
  /** Keys the tenant has overridden; the rest are deployment defaults. */
  overridden: string[];
}

export interface AssistantSettingsResponse {
  settings: ResolvedAssistantSettings;
  keys: Array<{ key: string; type: string; label: string; overridden: boolean }>;
}

export interface AssistantPromptTemplate {
  id: string;
  tenantId: string;
  tool: string;
  template: string;
  createdAt: string;
  updatedAt: string;
}
