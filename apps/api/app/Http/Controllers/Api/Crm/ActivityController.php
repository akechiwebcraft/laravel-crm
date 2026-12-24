<?php

namespace App\Http\Controllers\Api\Crm;

use App\Models\CrmActivity;
use App\Support\ApiResponse;
use App\Support\Notifier;
use App\Support\Pagination;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * CRM activities (ported from crm-service ActivitiesService, plus editing,
 * completing and deleting, which the Node service did not have).
 *
 * An activity is only visible to someone who may read the record it is
 * attached to: a viewer of leads but not companies never sees company calls.
 * The author edits their own activity; anyone with crm.activity.update may
 * complete or reopen it; deleting needs authorship or crm.activity.delete.
 */
class ActivityController extends CrmController
{
    private const SORTABLE = ['createdAt' => 'created_at', 'dueAt' => 'due_at', 'type' => 'type'];

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'relatedType' => ['nullable', Rule::in(array_keys(CrmActivity::RELATED))],
            'relatedId' => ['nullable', 'uuid'],
            'type' => ['nullable', Rule::in(CrmActivity::TYPES)],
            'status' => ['nullable', Rule::in(['scheduled', 'overdue', 'done'])],
            'mine' => ['nullable', 'boolean'],
            'search' => ['nullable', 'string', 'max:100'],
            'sort' => ['nullable', 'string', 'max:30'],
        ]);
        if (! empty($data['relatedType']) && ! $this->allows(CrmActivity::RELATED[$data['relatedType']][1])) {
            throw new AccessDeniedHttpException('You cannot see that kind of record.');
        }

        $query = CrmActivity::with(['owner:id,name', 'author:id,name'])->whereIn('related_type', $this->readableTypes());
        foreach (['relatedType' => 'related_type', 'relatedId' => 'related_id', 'type' => 'type'] as $wire => $column) {
            if (! empty($data[$wire])) {
                $query->where($column, $data[$wire]);
            }
        }
        match ($data['status'] ?? null) {
            'done' => $query->where('status', 'done'),
            'scheduled' => $query->where('status', 'scheduled'),
            'overdue' => $query->where('status', 'scheduled')->whereNotNull('due_at')->where('due_at', '<', now()),
            default => null,
        };
        if (! empty($data['mine'])) {
            $query->where('owner_id', $request->user()->id);
        }
        $this->applySearch($query, $data['search'] ?? null, ['subject', 'detail', 'related_name']);

        if (! empty($data['sort'])) {
            Pagination::applySort($query, $data['sort'], self::SORTABLE);
        } elseif (in_array($data['status'] ?? null, ['scheduled', 'overdue'], true)) {
            $query->orderBy('due_at')->orderBy('id'); // what's due first
        } else {
            $query->latest('created_at')->orderByDesc('id');
        }

        [$items, $meta] = Pagination::paginate($query, $request, fn (CrmActivity $a) => $this->present($a, $request));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(CrmActivity::TYPES)],
            'subject' => ['required', 'string', 'min:1', 'max:200'],
            'detail' => ['nullable', 'string', 'max:4000'],
            'direction' => ['nullable', Rule::in(CrmActivity::DIRECTIONS)],
            'status' => ['nullable', Rule::in(['done', 'scheduled'])],
            'dueAt' => ['nullable', 'date', 'required_if:status,scheduled'],
            'relatedType' => ['required', Rule::in(array_keys(CrmActivity::RELATED))],
            'relatedId' => ['required', 'uuid'],
            'ownerId' => ['nullable', 'uuid', $this->tenantMember()],
        ]);
        $record = $this->related($data['relatedType'], $data['relatedId']);
        $status = $data['status'] ?? 'done';
        $me = $request->user()->id;

        $activity = CrmActivity::create([
            'type' => $data['type'],
            'subject' => trim($data['subject']),
            'detail' => $data['detail'] ?? null,
            // Direction only means something for calls and emails.
            'direction' => in_array($data['type'], ['call', 'email'], true) ? ($data['direction'] ?? null) : null,
            'status' => $status,
            'due_at' => $data['dueAt'] ?? null,
            'completed_at' => $status === 'done' ? now() : null,
            'related_type' => $data['relatedType'],
            'related_id' => $record->getKey(),
            'related_name' => $record->name,
            'owner_id' => $data['ownerId'] ?? $me,
            'created_by' => $me,
        ]);
        $this->touch($record);
        $this->audit->record('crm', 'crm.activity', $activity->id, 'CREATE', ['type' => $activity->type, 'relatedType' => $activity->related_type, 'relatedId' => $activity->related_id]);
        if ($activity->owner_id !== $me && $status === 'scheduled') {
            Notifier::send($activity->owner_id, 'crm', "Follow-up for you: {$activity->subject}", $record->name.($activity->due_at ? ' · due '.$activity->due_at->toDateString() : ''), $this->link($activity));
        }

        return ApiResponse::created($this->present($activity->load(['owner:id,name', 'author:id,name']), $request), 'Activity logged');
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $activity = $this->visible($id);
        $data = $request->validate([
            'subject' => ['sometimes', 'string', 'min:1', 'max:200'],
            'detail' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'direction' => ['sometimes', 'nullable', Rule::in(CrmActivity::DIRECTIONS)],
            'dueAt' => ['sometimes', 'nullable', 'date'],
            'ownerId' => ['sometimes', 'uuid', $this->tenantMember()],
            'status' => ['sometimes', Rule::in(['done', 'scheduled'])],
        ]);
        $this->assertNotStale($activity, $request);
        $isAuthor = $activity->created_by === $request->user()->id;
        // Others may only complete or reopen.
        if (! $isAuthor && ! $this->allows('crm.activity.update')) {
            throw new AccessDeniedHttpException('Only the person who logged this activity, or someone allowed to update activities, can change it.');
        }
        if (! $isAuthor && array_diff(array_keys($data), ['status']) !== []) {
            throw new AccessDeniedHttpException('Only the person who logged this activity can edit it. You can still mark it done or reopen it.');
        }

        $columns = $this->toColumns($data, ['subject' => 'subject', 'detail' => 'detail', 'direction' => 'direction', 'dueAt' => 'due_at', 'ownerId' => 'owner_id']);
        if (isset($data['status'])) {
            $columns['status'] = $data['status'];
            if ($data['status'] !== $activity->status) {
                $columns['completed_at'] = $data['status'] === 'done' ? now() : null;
            }
        }
        $newStatus = $columns['status'] ?? $activity->status;
        $newDue = array_key_exists('due_at', $columns) ? $columns['due_at'] : $activity->due_at;
        if ($newStatus === 'scheduled' && $newDue === null) {
            throw ValidationException::withMessages(['dueAt' => 'A scheduled activity needs a due date.']);
        }
        if (! in_array($activity->type, ['call', 'email'], true)) {
            unset($columns['direction']);
        }
        $previousOwner = $activity->owner_id;
        $activity->update($columns);
        if (($columns['status'] ?? null) === 'done') {
            $this->touch($this->related($activity->related_type, $activity->related_id, mustExist: false));
        }
        $this->audit->record('crm', 'crm.activity', $activity->id, 'UPDATE', $this->auditMeta($request));
        if ($activity->owner_id !== $previousOwner && $activity->owner_id !== $request->user()->id && $activity->status === 'scheduled') {
            Notifier::send($activity->owner_id, 'crm', "Follow-up for you: {$activity->subject}", $activity->related_name, $this->link($activity));
        }

        return ApiResponse::ok($this->present($activity->fresh(['owner:id,name', 'author:id,name']), $request), 'Activity updated');
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $activity = $this->visible($id);
        if ($activity->created_by !== $request->user()->id && ! $this->allows('crm.activity.delete')) {
            throw new AccessDeniedHttpException('Only the person who logged this activity, or someone allowed to delete activities, can delete it.');
        }
        $activity->delete();
        $this->audit->record('crm', 'crm.activity', $id, 'DELETE');

        return ApiResponse::ok(null, 'Activity deleted');
    }

    // ── Helpers ───────────────────────────────────────────────────────────

    /** @return list<string> */
    private function readableTypes(): array
    {
        return array_values(array_filter(array_keys(CrmActivity::RELATED), fn ($t) => $this->allows(CrmActivity::RELATED[$t][1])));
    }

    private function visible(string $id): CrmActivity
    {
        return CrmActivity::whereIn('related_type', $this->readableTypes())->find($id) ?? throw new NotFoundHttpException('Activity not found');
    }

    /** The lead/contact/company the activity is about: same tenant, not deleted, readable by the caller. */
    private function related(string $type, string $id, bool $mustExist = true): ?Model
    {
        [$class, $permission] = CrmActivity::RELATED[$type];
        if (! $this->allows($permission)) {
            throw new AccessDeniedHttpException('You cannot see that record.');
        }
        /** @var Builder $q */
        $q = $class::query();
        $record = $q->find($id);
        if (! $record && $mustExist) {
            throw ValidationException::withMessages(['relatedId' => 'That record does not exist in this workspace.']);
        }

        return $record;
    }

    private function touch(?Model $record): void
    {
        if (! $record) {
            return;
        }
        // Not a user edit: keep updated_at (and its optimistic lock) as it is.
        $record->timestamps = false;
        $record->forceFill(['last_activity_at' => now()])->saveQuietly();
        $record->timestamps = true;
    }

    private function link(CrmActivity $a): string
    {
        return "/crm/activities?relatedType={$a->related_type}&relatedId={$a->related_id}";
    }

    /** @return array<string, mixed> */
    private function present(CrmActivity $a, Request $request): array
    {
        $me = $request->user()->id;

        return [
            'id' => $a->id,
            'type' => $a->type,
            'subject' => $a->subject,
            'detail' => $a->detail,
            'direction' => $a->direction,
            'status' => $a->isOverdue() ? 'overdue' : $a->status,
            'dueAt' => $a->due_at?->toIso8601String(),
            'completedAt' => $a->completed_at?->toIso8601String(),
            'relatedType' => $a->related_type,
            'relatedId' => $a->related_id,
            'relatedName' => $a->related_name,
            'owner' => $a->owner ? ['id' => $a->owner->id, 'name' => $a->owner->name] : null,
            'author' => $a->author ? ['id' => $a->author->id, 'name' => $a->author->name] : null,
            'createdAt' => $a->created_at?->toIso8601String(),
            'updatedAt' => $a->updated_at?->toIso8601String(),
            'canEdit' => $a->created_by === $me,
            'canDelete' => $a->created_by === $me || $this->allows('crm.activity.delete'),
        ];
    }
}
