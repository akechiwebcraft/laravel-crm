/**
 * Search Service client — global search across entities (projects, employees,
 * tasks, deals, documents). Maps to the gateway `search` upstream (`/search`).
 * The AI / natural-language search is served by the Assistant Service.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  CreateFavoriteInput,
  Favorite,
  SavedView,
  SavedViewInput,
  SavedViewUpdate,
  SearchQuery,
  SearchResults,
} from './models';
import { buildQuery } from './query';

export class SearchService {
  constructor(private readonly client: ApiClient) {}

  search(query: SearchQuery): Promise<ApiResponse<SearchResults>> {
    return this.client.get<SearchResults>(`/search${buildQuery(query)}`);
  }

  /** Typeahead suggestions for the search box / Cmd-K (doc 18). */
  suggest(q: string): Promise<ApiResponse<string[]>> {
    return this.client.get<string[]>(`/search/suggest${buildQuery({ q })}`);
  }

  /** The caller's recent searches (doc 18). */
  recentSearches(): Promise<ApiResponse<string[]>> {
    return this.client.get<string[]>('/search/recent');
  }

  clearRecentSearches(): Promise<ApiResponse<void>> {
    return this.client.del<void>('/search/recent');
  }

  // ── Saved views (doc 18) ──
  listViews(entity: string): Promise<ApiResponse<SavedView[]>> {
    return this.client.get<SavedView[]>(`/search/views${buildQuery({ entity })}`);
  }

  createView(input: SavedViewInput): Promise<ApiResponse<SavedView>> {
    return this.client.post<SavedView>('/search/views', input);
  }

  updateView(id: string, input: SavedViewUpdate): Promise<ApiResponse<SavedView>> {
    return this.client.put<SavedView>(`/search/views/${encodeURIComponent(id)}`, input);
  }

  deleteView(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/search/views/${encodeURIComponent(id)}`);
  }

  // ── Favorites / pinning (doc 20) — feeds the portal's Favorites nav group. ──
  listFavorites(entityType?: string): Promise<ApiResponse<Favorite[]>> {
    return this.client.get<Favorite[]>(`/search/favorites${buildQuery(entityType ? { entityType } : undefined)}`);
  }

  addFavorite(input: CreateFavoriteInput): Promise<ApiResponse<Favorite>> {
    return this.client.post<Favorite>('/search/favorites', input);
  }

  removeFavorite(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/search/favorites/${encodeURIComponent(id)}`);
  }

  // ── Search administration ────────────────────────────────────────────────
  // Synonyms and entity-type rules are applied on the query path, not just
  // stored — see `SearchService.search` in search-service.

  listSynonyms(): Promise<ApiResponse<{ items: SearchSynonym[] }>> {
    return this.client.get<{ items: SearchSynonym[] }>('/search/config/synonyms');
  }

  createSynonym(input: { term: string; canonical: string }): Promise<ApiResponse<SearchSynonym>> {
    return this.client.post<SearchSynonym>('/search/config/synonyms', input);
  }

  updateSynonym(id: string, input: { term?: string; canonical?: string }): Promise<ApiResponse<SearchSynonym>> {
    return this.client.patch<SearchSynonym>(`/search/config/synonyms/${encodeURIComponent(id)}`, input);
  }

  deleteSynonym(id: string): Promise<ApiResponse<{ success: boolean }>> {
    return this.client.del<{ success: boolean }>(`/search/config/synonyms/${encodeURIComponent(id)}`);
  }

  listSearchEntityTypes(): Promise<ApiResponse<{ items: SearchEntityTypeConfig[] }>> {
    return this.client.get<{ items: SearchEntityTypeConfig[] }>('/search/config/entity-types');
  }

  upsertSearchEntityType(
    input: { key: string; label?: string; sortOrder?: number; enabled?: boolean },
  ): Promise<ApiResponse<SearchEntityTypeConfig>> {
    return this.client.put<SearchEntityTypeConfig>('/search/config/entity-types', input);
  }

  searchIndexStatus(): Promise<ApiResponse<{ items: SearchIndexStatusRow[]; totalDocuments: number }>> {
    return this.client.get<{ items: SearchIndexStatusRow[]; totalDocuments: number }>('/search/index/status');
  }

  refreshSearchIndexStatus(): Promise<ApiResponse<{ refreshed: number; items: SearchIndexStatusRow[] }>> {
    return this.client.post<{ refreshed: number; items: SearchIndexStatusRow[] }>('/search/index/status/refresh', {});
  }
}

export interface SearchSynonym {
  id: string;
  tenantId: string;
  term: string;
  canonical: string;
  createdAt: string;
}

export interface SearchEntityTypeConfig {
  key: string;
  label: string;
  sortOrder: number;
  enabled: boolean;
  /** False when the tenant has never customised this type — defaults are in effect. */
  configured: boolean;
}

export interface SearchIndexStatusRow {
  entityType: string;
  documents: number;
  lastIndexed: string | null;
}
