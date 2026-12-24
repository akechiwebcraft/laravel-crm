/**
 * Knowledge Base client — help-center articles and categories. Maps to the
 * gateway `knowledgeBase` upstream (`/knowledge-base/*`). PLATFORM domain
 * (content is platform-wide, not tenant-scoped).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  KbArticle,
  KbArticleInput,
  KbArticleListQuery,
  KbCategory,
  KbCategoryInput,
} from './models';
import { buildQuery } from './query';

export class KnowledgeBaseService {
  constructor(private readonly client: ApiClient) {}

  // ── Categories ──
  listCategories(): Promise<ApiResponse<{ items: KbCategory[] }>> {
    return this.client.get<{ items: KbCategory[] }>('/knowledge-base/categories');
  }

  getCategory(id: string): Promise<ApiResponse<KbCategory>> {
    return this.client.get<KbCategory>(`/knowledge-base/categories/${encodeURIComponent(id)}`);
  }

  createCategory(input: KbCategoryInput): Promise<ApiResponse<KbCategory>> {
    return this.client.post<KbCategory>('/knowledge-base/categories', input);
  }

  updateCategory(id: string, input: Partial<KbCategoryInput>): Promise<ApiResponse<KbCategory>> {
    return this.client.patch<KbCategory>(`/knowledge-base/categories/${encodeURIComponent(id)}`, input);
  }

  categoryArticles(id: string): Promise<ApiResponse<KbArticle[]>> {
    return this.client.get<KbArticle[]>(`/knowledge-base/categories/${encodeURIComponent(id)}/articles`);
  }

  deleteCategory(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/knowledge-base/categories/${encodeURIComponent(id)}`);
  }

  // ── Articles ──
  listArticles(query?: KbArticleListQuery): Promise<ApiResponse<{ items: KbArticle[] }>> {
    return this.client.get<{ items: KbArticle[] }>(`/knowledge-base/articles${buildQuery(query)}`);
  }

  getArticle(id: string): Promise<ApiResponse<KbArticle>> {
    return this.client.get<KbArticle>(`/knowledge-base/articles/${encodeURIComponent(id)}`);
  }

  createArticle(input: KbArticleInput): Promise<ApiResponse<KbArticle>> {
    return this.client.post<KbArticle>('/knowledge-base/articles', input);
  }

  updateArticle(id: string, input: Partial<KbArticleInput> & { status?: string }): Promise<ApiResponse<KbArticle>> {
    return this.client.patch<KbArticle>(`/knowledge-base/articles/${encodeURIComponent(id)}`, input);
  }

  publishArticle(id: string): Promise<ApiResponse<KbArticle>> {
    return this.client.post<KbArticle>(`/knowledge-base/articles/${encodeURIComponent(id)}/publish`, {});
  }

  archiveArticle(id: string): Promise<ApiResponse<KbArticle>> {
    return this.client.post<KbArticle>(`/knowledge-base/articles/${encodeURIComponent(id)}/archive`, {});
  }

  recordView(id: string): Promise<ApiResponse<{ views: number }>> {
    return this.client.post<{ views: number }>(`/knowledge-base/articles/${encodeURIComponent(id)}/view`, {});
  }

  feedback(id: string, helpful: boolean): Promise<ApiResponse<KbArticle>> {
    return this.client.post<KbArticle>(`/knowledge-base/articles/${encodeURIComponent(id)}/feedback`, { helpful });
  }

  deleteArticle(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/knowledge-base/articles/${encodeURIComponent(id)}`);
  }
}
