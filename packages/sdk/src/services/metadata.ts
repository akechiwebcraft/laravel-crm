/**
 * Custom fields platform client (doc 23) — maps to the gateway `metadata`
 * upstream (`/metadata/*`). Tenant-scoped field definitions/picklists/layout
 * for entities registered in metadata-service's platform-wide entity
 * registry. v1 has only `leads` wired end-to-end on the owning-service side;
 * this client is entity-agnostic so the remaining 7 target entities are a
 * drop-in repeat once their services adopt custom fields.
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  CreateFieldInput,
  EntityLayout,
  FieldDefinition,
  LayoutSection,
  MetadataEntityDefinition,
  PicklistValueOption,
  UpdateFieldInput,
} from './models';

export class MetadataService {
  constructor(private readonly client: ApiClient) {}

  /** Platform-wide registry of entities that support custom fields. */
  listEntities(): Promise<ApiResponse<{ items: MetadataEntityDefinition[] }>> {
    return this.client.get<{ items: MetadataEntityDefinition[] }>('/metadata/entities');
  }

  listFields(entity: string, includeArchived?: boolean): Promise<ApiResponse<{ items: FieldDefinition[] }>> {
    return this.client.get<{ items: FieldDefinition[] }>(
      `/metadata/${encodeURIComponent(entity)}/fields${includeArchived ? '?archived=true' : ''}`,
    );
  }

  createField(entity: string, input: CreateFieldInput): Promise<ApiResponse<FieldDefinition>> {
    return this.client.post<FieldDefinition>(`/metadata/${encodeURIComponent(entity)}/fields`, input);
  }

  updateField(entity: string, id: string, input: UpdateFieldInput): Promise<ApiResponse<FieldDefinition>> {
    return this.client.put<FieldDefinition>(
      `/metadata/${encodeURIComponent(entity)}/fields/${encodeURIComponent(id)}`,
      input,
    );
  }

  reorderFields(entity: string, ids: string[]): Promise<ApiResponse<void>> {
    return this.client.post<void>(`/metadata/${encodeURIComponent(entity)}/fields/reorder`, { ids });
  }

  archiveField(entity: string, id: string): Promise<ApiResponse<FieldDefinition>> {
    return this.client.post<FieldDefinition>(
      `/metadata/${encodeURIComponent(entity)}/fields/${encodeURIComponent(id)}/archive`,
      {},
    );
  }

  listPicklistValues(entity: string, fieldId: string): Promise<ApiResponse<{ items: PicklistValueOption[] }>> {
    return this.client.get<{ items: PicklistValueOption[] }>(
      `/metadata/${encodeURIComponent(entity)}/fields/${encodeURIComponent(fieldId)}/picklist`,
    );
  }

  addPicklistValue(
    entity: string,
    fieldId: string,
    input: { value: string; label: string },
  ): Promise<ApiResponse<PicklistValueOption>> {
    return this.client.post<PicklistValueOption>(
      `/metadata/${encodeURIComponent(entity)}/fields/${encodeURIComponent(fieldId)}/picklist/values`,
      input,
    );
  }

  updatePicklistValue(
    entity: string,
    fieldId: string,
    valueId: string,
    input: { label?: string; order?: number; active?: boolean },
  ): Promise<ApiResponse<PicklistValueOption>> {
    return this.client.put<PicklistValueOption>(
      `/metadata/${encodeURIComponent(entity)}/fields/${encodeURIComponent(fieldId)}/picklist/values/${encodeURIComponent(valueId)}`,
      input,
    );
  }

  getLayout(entity: string): Promise<ApiResponse<EntityLayout>> {
    return this.client.get<EntityLayout>(`/metadata/${encodeURIComponent(entity)}/layout`);
  }

  saveLayout(entity: string, sections: LayoutSection[]): Promise<ApiResponse<EntityLayout>> {
    return this.client.put<EntityLayout>(`/metadata/${encodeURIComponent(entity)}/layout`, { sections });
  }
}
