/**
 * Task Service client — agile work items (epics, stories, tasks, subtasks,
 * bugs), sprints and the backlog, plus task sub-resources (comments,
 * attachments, checklist). Maps to the gateway `task` upstream (`/tasks`).
 */
import type { ApiClient } from '../core/api-client';
import type { ApiResponse } from '../core/types';
import type {
  AddTaskDependencyInput,
  Attachment,
  AttachmentDownloadUrl,
  BulkActionRequest,
  BulkOutcome,
  ChecklistItem,
  ExportJobRef,
  Epic,
  MoveTaskInput,
  Sprint,
  RestoreOptions,
  SetRecurrenceInput,
  Task,
  TaskComment,
  TaskQuery,
  TaskRecurrence,
  TaskRollup,
  TipTapDoc,
} from './models';
import { buildQuery } from './query';

export class TaskService {
  constructor(private readonly client: ApiClient) {}

  list(query?: TaskQuery): Promise<ApiResponse<{ items: Task[] }>> {
    return this.client.get<{ items: Task[] }>(`/tasks${buildQuery(query)}`);
  }

  get(id: string): Promise<ApiResponse<Task>> {
    return this.client.get<Task>(`/tasks/${encodeURIComponent(id)}`);
  }

  create(body: Pick<Task, 'title'> & Partial<Task>): Promise<ApiResponse<Task>> {
    return this.client.post<Task>('/tasks', body);
  }

  // (doc 20) — `restore` optionally sets an optimistic-lock precondition and/or
  // an `x-restore-of` provenance header for the History-tab restore flow.
  update(id: string, patch: Partial<Task>, restore?: RestoreOptions): Promise<ApiResponse<Task>> {
    return this.client.patch<Task>(
      `/tasks/${encodeURIComponent(id)}`,
      { ...patch, expectedUpdatedAt: restore?.expectedUpdatedAt },
      restore?.restoreOf ? { headers: { 'x-restore-of': restore.restoreOf } } : undefined,
    );
  }

  /**
   * Doc 30 — the one board-move endpoint every surface (`/tasks`, project
   * board, sprint board) shares: status + where in the column (before/after
   * a neighbor). Server-assigns the lexorank `orderKey` — never client-computed.
   */
  move(id: string, input: MoveTaskInput): Promise<ApiResponse<Task>> {
    return this.client.patch<Task>(`/tasks/${encodeURIComponent(id)}/move`, input);
  }

  remove(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/tasks/${encodeURIComponent(id)}`);
  }

  /**
   * Doc 30 W6 — bulk action over a page selection (`ids`) or a
   * select-all-matching `filter` the server re-resolves. `dryRun` returns only
   * the matched count, for the confirm dialog.
   */
  bulk(req: BulkActionRequest, dryRun?: boolean): Promise<ApiResponse<BulkOutcome>> {
    return this.client.post<BulkOutcome>(dryRun ? '/tasks/bulk?dryRun=1' : '/tasks/bulk', req);
  }

  /** Doc 30 W6 — CSV export of whatever the current filter matches. */
  export(query?: TaskQuery): Promise<ApiResponse<ExportJobRef>> {
    return this.client.get<ExportJobRef>(`/tasks/export${buildQuery(query)}`);
  }

  // ── Rollups (doc 30) ──
  rollup(id: string): Promise<ApiResponse<TaskRollup>> {
    return this.client.get<TaskRollup>(`/tasks/${encodeURIComponent(id)}/rollup`);
  }

  projectRollup(projectId: string): Promise<ApiResponse<TaskRollup>> {
    return this.client.get<TaskRollup>(`/tasks/rollup?projectId=${encodeURIComponent(projectId)}`);
  }

  // ── Dependencies (doc 30) ──
  addDependency(id: string, input: AddTaskDependencyInput): Promise<ApiResponse<Task>> {
    return this.client.post<Task>(`/tasks/${encodeURIComponent(id)}/dependencies`, input);
  }

  removeDependency(id: string, otherId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/tasks/${encodeURIComponent(id)}/dependencies/${encodeURIComponent(otherId)}`);
  }

  // ── Watchers (doc 30) ──
  watch(id: string): Promise<ApiResponse<void>> {
    return this.client.post<void>(`/tasks/${encodeURIComponent(id)}/watchers/me`, {});
  }

  unwatch(id: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/tasks/${encodeURIComponent(id)}/watchers/me`);
  }

  // ── Sub-resources ──
  // (doc 20) — bodyJson is untrusted TipTap JSON, sanitized server-side.
  addComment(id: string, bodyJson: TipTapDoc): Promise<ApiResponse<TaskComment>> {
    return this.client.post<TaskComment>(`/tasks/${encodeURIComponent(id)}/comments`, { bodyJson });
  }

  toggleCommentReaction(taskId: string, commentId: string, emoji: string): Promise<ApiResponse<TaskComment>> {
    return this.client.post<TaskComment>(
      `/tasks/${encodeURIComponent(taskId)}/comments/${encodeURIComponent(commentId)}/reactions/toggle`,
      { emoji },
    );
  }

  setChecklistItem(id: string, itemId: string, done: boolean): Promise<ApiResponse<ChecklistItem>> {
    return this.client.patch<ChecklistItem>(
      `/tasks/${encodeURIComponent(id)}/checklist/${encodeURIComponent(itemId)}`,
      { done },
    );
  }

  // ── Recurrence ──
  //
  // The engine runs server-side when a task enters a done column; these only
  // manage the rule. There is no portal UI for recurrence yet — the generation
  // engine and this API are the piece that was missing.

  setRecurrence(id: string, rule: SetRecurrenceInput): Promise<ApiResponse<TaskRecurrence>> {
    return this.client.put<TaskRecurrence>(`/tasks/${encodeURIComponent(id)}/recurrence`, rule);
  }

  clearRecurrence(id: string): Promise<ApiResponse<{ removed: boolean }>> {
    return this.client.del<{ removed: boolean }>(`/tasks/${encodeURIComponent(id)}/recurrence`);
  }

  // ── Sprints & epics ──
  sprints(query?: TaskQuery): Promise<ApiResponse<Sprint[]>> {
    return this.client.get<Sprint[]>(`/sprints${buildQuery(query)}`);
  }

  epics(query?: TaskQuery): Promise<ApiResponse<Epic[]>> {
    return this.client.get<Epic[]>(`/epics${buildQuery(query)}`);
  }

  // ── Attachments (doc 19) — rows live in ops-service; upload is a direct
  // browser multipart POST to this same path via the BFF catch-all proxy. ──
  attachments(id: string): Promise<ApiResponse<{ items: Attachment[] }>> {
    return this.client.get<{ items: Attachment[] }>(`/tasks/${encodeURIComponent(id)}/attachments`);
  }

  attachmentDownloadUrl(taskId: string, attachmentId: string): Promise<ApiResponse<AttachmentDownloadUrl>> {
    return this.client.get<AttachmentDownloadUrl>(
      `/tasks/${encodeURIComponent(taskId)}/attachments/${encodeURIComponent(attachmentId)}/download-url`,
    );
  }

  deleteAttachment(attachmentId: string): Promise<ApiResponse<void>> {
    return this.client.del<void>(`/tasks/attachments/${encodeURIComponent(attachmentId)}`);
  }
}
