/**
 * Operations client — scheduled jobs and storage. Maps to the gateway `ops`
 * upstream (`/jobs/*` and `/storage/*`). PLATFORM domain (not tenant-scoped).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  ExportJob,
  Job,
  JobInput,
  JobListQuery,
  JobRun,
  LogQuery,
  LogQueryResult,
  Note,
  NoteInput,
  NoteUpdateInput,
  StorageBucket,
  StorageBucketInput,
  StorageBucketListQuery,
  StorageObject,
  StorageObjectInput,
  StorageUsage,
} from './models';
import { buildQuery } from './query';

export class OpsService {
  constructor(private readonly client: ApiClient) {}

  // ── CSV export jobs (doc 17) ──
  /** Poll an async export job's status. */
  getExportJob(id: string): Promise<ApiResponse<ExportJob>> {
    return this.client.get<ExportJob>(`/exports/${encodeURIComponent(id)}`);
  }

  /** List the caller's recent export jobs. */
  listExportJobs(): Promise<ApiResponse<{ items: ExportJob[] }>> {
    return this.client.get<{ items: ExportJob[] }>('/exports');
  }

  // ── Jobs ──
  listJobs(query?: JobListQuery): Promise<ApiResponse<{ items: Job[] }>> {
    return this.client.get<{ items: Job[] }>(`/jobs${buildQuery(query)}`);
  }

  getJob(id: string): Promise<ApiResponse<Job>> {
    return this.client.get<Job>(`/jobs/${encodeURIComponent(id)}`);
  }

  createJob(input: JobInput): Promise<ApiResponse<Job>> {
    return this.client.post<Job>('/jobs', input);
  }

  updateJob(id: string, input: Partial<JobInput> & { status?: string }): Promise<ApiResponse<Job>> {
    return this.client.patch<Job>(`/jobs/${encodeURIComponent(id)}`, input);
  }

  runJob(id: string): Promise<ApiResponse<JobRun>> {
    return this.client.post<JobRun>(`/jobs/${encodeURIComponent(id)}/run`, {});
  }

  jobRuns(id: string): Promise<ApiResponse<JobRun[]>> {
    return this.client.get<JobRun[]>(`/jobs/${encodeURIComponent(id)}/runs`);
  }

  deleteJob(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/jobs/${encodeURIComponent(id)}`);
  }

  // ── Storage ──
  listBuckets(query?: StorageBucketListQuery): Promise<ApiResponse<{ items: StorageBucket[] }>> {
    return this.client.get<{ items: StorageBucket[] }>(`/storage/buckets${buildQuery(query)}`);
  }

  getBucket(id: string): Promise<ApiResponse<StorageBucket>> {
    return this.client.get<StorageBucket>(`/storage/buckets/${encodeURIComponent(id)}`);
  }

  createBucket(input: StorageBucketInput): Promise<ApiResponse<StorageBucket>> {
    return this.client.post<StorageBucket>('/storage/buckets', input);
  }

  updateBucket(id: string, input: Partial<StorageBucketInput> & { status?: string }): Promise<ApiResponse<StorageBucket>> {
    return this.client.patch<StorageBucket>(`/storage/buckets/${encodeURIComponent(id)}`, input);
  }

  bucketObjects(id: string): Promise<ApiResponse<StorageObject[]>> {
    return this.client.get<StorageObject[]>(`/storage/buckets/${encodeURIComponent(id)}/objects`);
  }

  addObject(id: string, input: StorageObjectInput): Promise<ApiResponse<StorageObject>> {
    return this.client.post<StorageObject>(`/storage/buckets/${encodeURIComponent(id)}/objects`, input);
  }

  deleteBucket(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/storage/buckets/${encodeURIComponent(id)}`);
  }

  // ── Logs (admin System Logs page, doc 09) ──
  /** `platform.monitoring.read`. Reports `configured: false` when no log backend is set up. */
  logs(query?: LogQuery): Promise<ApiResponse<LogQueryResult>> {
    return this.client.get<LogQueryResult>(`/logs${buildQuery(query)}`);
  }

  // ── Notes (doc 15) — tenant+user scoped, owner-only ──
  listNotes(includeArchived?: boolean): Promise<ApiResponse<{ items: Note[] }>> {
    return this.client.get<{ items: Note[] }>(`/notes${includeArchived ? '?archived=true' : ''}`);
  }

  createNote(input: NoteInput): Promise<ApiResponse<Note>> {
    return this.client.post<Note>('/notes', input);
  }

  updateNote(id: string, input: NoteUpdateInput): Promise<ApiResponse<Note>> {
    return this.client.patch<Note>(`/notes/${encodeURIComponent(id)}`, input);
  }

  reorderNotes(ids: string[]): Promise<ApiResponse<void>> {
    return this.client.patch<void>('/notes/reorder', { ids });
  }

  deleteNote(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/notes/${encodeURIComponent(id)}`);
  }

  // ── Attachment storage usage (doc 19) — Settings quota indicator ──
  storageUsage(tenantId: string): Promise<ApiResponse<StorageUsage>> {
    return this.client.get<StorageUsage>(`/storage/tenants/${encodeURIComponent(tenantId)}/usage`);
  }
}
