<?php

namespace App\Http\Controllers\Api\Tasks;

use App\Http\Controllers\Api\ApiController;
use App\Models\Sprint;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\TaskComment;
use App\Models\User;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Ported from services/task-service (tasks, board move, checklist,
 * comments, dependencies, watchers). Not ported yet: sprints, epics,
 * subtasks, recurrence, attachments, import/export, tenant-configurable
 * columns.
 */
class TaskController extends ApiController
{
    private const FIELDS = [
        'title' => 'title', 'description' => 'description', 'type' => 'type', 'priority' => 'priority',
        'projectId' => 'project_id', 'assigneeId' => 'assignee_id', 'storyPoints' => 'story_points',
        'startDate' => 'start_date', 'dueDate' => 'due_date', 'labels' => 'labels',
    ];

    private const SORTABLE = [
        'title' => 'title', 'number' => 'number', 'priority' => 'priority', 'status' => 'status',
        'dueDate' => 'due_date', 'position' => 'position', 'createdAt' => 'created_at', 'updatedAt' => 'updated_at',
    ];

    /** Max cards returned per board column. */
    private const BOARD_LIMIT = 100;

    public function columns(): JsonResponse
    {
        return ApiResponse::ok(Task::COLUMNS);
    }

    public function index(Request $request): JsonResponse
    {
        $query = $this->filtered($request);
        if (in_array($status = $request->query('status'), Task::columnKeys(), true)) {
            $query->where('status', $status);
        }
        Pagination::applySort($query, $request->query('sort'), self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** GET /tasks/board — every column with its cards (in board order) and total. */
    public function board(Request $request): JsonResponse
    {
        $columns = array_map(function (array $column) use ($request) {
            $query = $this->filtered($request)->where('status', $column['key']);
            $total = (clone $query)->count();
            $cards = $query->orderBy('position')->orderBy('number')->limit(self::BOARD_LIMIT)->get();

            return $column + ['total' => $total, 'tasks' => $cards->map(self::present(...))->values()];
        }, Task::COLUMNS);

        return ApiResponse::ok($columns);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(creating: true));

        $task = $this->withNumberRetry(fn () => DB::transaction(function () use ($data, $request) {
            $task = new Task($this->toColumns($data, self::FIELDS));
            $task->created_by = $request->user()->id;
            $task->status = $data['status'] ?? 'todo';
            // Per-tenant human number; the unique index catches a racing insert.
            $task->number = (int) Task::withTrashed()->lockForUpdate()->orderByDesc('number')->value('number') + 1;
            $task->position = (int) Task::where('status', $task->status)->max('position') + 1;
            $this->snapshotAssignee($task);
            $this->syncCompletion($task);
            $task->save();

            return $task;
        }));

        $this->audit->record('task', 'task.task', $task->id, 'CREATE', $this->auditMeta($request));

        return ApiResponse::created(self::present($task->refresh()), 'Task created');
    }

    public function show(Request $request, string $id): JsonResponse
    {
        return ApiResponse::ok($this->detail($id, $request->user()->id));
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $task = Task::findOrFail($id);
        $data = $request->validate($this->rules(creating: false));
        $this->assertNotStale($task, $request);

        DB::transaction(function () use ($task, $data) {
            $task->fill($this->toColumns($data, self::FIELDS));
            $this->snapshotAssignee($task);
            if (isset($data['status']) && $data['status'] !== $task->status) {
                $this->placeInColumn($task, $data['status'], null);
            }
            $task->save();
        });

        $this->audit->record('task', 'task.task', $task->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::present($task->refresh()), 'Task updated');
    }

    /**
     * POST /tasks/{id}/move — { status, position? }. Position is the 0-based
     * index within the target column (omitted = bottom).
     */
    public function move(Request $request, string $id): JsonResponse
    {
        $task = Task::findOrFail($id);
        $data = $request->validate([
            'status' => ['required', 'string', Rule::in(Task::columnKeys())],
            'position' => ['nullable', 'integer', 'min:0'],
        ]);

        DB::transaction(function () use ($task, $data) {
            $this->placeInColumn($task, $data['status'], $data['position'] ?? null);
            $task->save();
        });
        $this->audit->record('task', 'task.task', $task->id, 'MOVE', ['status' => $task->status]);

        return ApiResponse::ok(self::present($task->refresh()), 'Task moved');
    }

    public function destroy(string $id): JsonResponse
    {
        $task = Task::findOrFail($id);
        $task->delete();
        $this->audit->record('task', 'task.task', $task->id, 'DELETE');

        return ApiResponse::ok(null, 'Task deleted');
    }

    // ── Checklist ──────────────────────────────────────────────────────────

    public function addChecklistItem(Request $request, string $id): JsonResponse
    {
        $task = Task::findOrFail($id);
        $data = $request->validate(['text' => ['required', 'string', 'max:300']]);
        $item = TaskChecklistItem::create([
            'task_id' => $task->id,
            'text' => $data['text'],
            'position' => (int) $task->checklist()->max('position') + 1,
        ]);
        $this->audit->record('task', 'task.checklist', $item->id, 'CREATE', ['taskId' => $task->id]);

        return ApiResponse::created(self::checklistItem($item), 'Checklist item added');
    }

    public function updateChecklistItem(Request $request, string $id, string $itemId): JsonResponse
    {
        $task = Task::findOrFail($id);
        $item = $task->checklist()->findOrFail($itemId);
        $data = $request->validate([
            'text' => ['sometimes', 'string', 'max:300'],
            'done' => ['sometimes', 'boolean'],
        ]);
        $item->update($data);
        $this->audit->record('task', 'task.checklist', $item->id, 'UPDATE', ['taskId' => $task->id]);

        return ApiResponse::ok(self::checklistItem($item), 'Checklist item updated');
    }

    public function deleteChecklistItem(string $id, string $itemId): JsonResponse
    {
        $task = Task::findOrFail($id);
        $item = $task->checklist()->findOrFail($itemId);
        $item->delete();
        $this->audit->record('task', 'task.checklist', $item->id, 'DELETE', ['taskId' => $task->id]);

        return ApiResponse::ok(null, 'Checklist item deleted');
    }

    // ── Dependencies and watchers ────────────────────────────────────────────

    /** POST /tasks/{id}/dependencies — { blockedById }: this task waits on that one. */
    public function addDependency(Request $request, string $id): JsonResponse
    {
        $task = Task::findOrFail($id);
        $data = $request->validate(['blockedById' => ['required', 'uuid']]);
        $blocker = Task::find($data['blockedById']);
        if ($blocker === null) {
            throw ValidationException::withMessages(['blockedById' => 'There is no such task.']);
        }
        if ($blocker->is($task)) {
            throw ValidationException::withMessages(['blockedById' => 'A task cannot wait on itself.']);
        }
        if ($task->blockers()->whereKey($blocker->id)->exists()) {
            throw ValidationException::withMessages(['blockedById' => "TASK-{$task->number} already waits on TASK-{$blocker->number}."]);
        }
        if ($this->dependsOn($blocker->id, $task->id)) {
            throw ValidationException::withMessages(['blockedById' => "TASK-{$blocker->number} already waits on TASK-{$task->number}, directly or through other tasks. That would be a loop."]);
        }

        $task->blockers()->attach($blocker->id, [
            'tenant_id' => $task->tenant_id,
            'created_by' => $request->user()->id,
            'created_at' => now(),
        ]);
        $this->audit->record('task', 'task.dependency', $task->id, 'CREATE', ['blockedById' => $blocker->id]);

        return ApiResponse::created($this->detail($task->id, $request->user()->id), 'Dependency added');
    }

    public function removeDependency(Request $request, string $id, string $blockerId): JsonResponse
    {
        $task = Task::findOrFail($id);
        if ($task->blockers()->detach($blockerId) === 0) {
            abort(404);
        }
        $this->audit->record('task', 'task.dependency', $task->id, 'DELETE', ['blockedById' => $blockerId]);

        return ApiResponse::ok($this->detail($task->id, $request->user()->id), 'Dependency removed');
    }

    /** POST /tasks/{id}/watch — follow the task yourself; DELETE stops. */
    public function watch(Request $request, string $id): JsonResponse
    {
        Task::findOrFail($id)->watch($request->user()->id);

        return ApiResponse::ok($this->detail($id, $request->user()->id), 'Watching');
    }

    public function unwatch(Request $request, string $id): JsonResponse
    {
        $task = Task::findOrFail($id);
        $task->watchers()->detach($request->user()->id);

        return ApiResponse::ok($this->detail($task->id, $request->user()->id), 'Stopped watching');
    }

    // ── Comments ───────────────────────────────────────────────────────────

    public function comments(Request $request, string $id): JsonResponse
    {
        $task = Task::findOrFail($id);
        $query = $task->comments()->getQuery()->orderBy('created_at')->orderBy('id');
        [$items, $meta] = Pagination::paginate($query, $request, self::comment(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function addComment(Request $request, string $id): JsonResponse
    {
        $task = Task::findOrFail($id);
        $data = $request->validate(['body' => ['required', 'string', 'max:10000']]);
        $comment = TaskComment::create([
            'task_id' => $task->id,
            'author_id' => $request->user()->id,
            'author_name' => $request->user()->name,
            'body' => $data['body'],
        ]);
        $this->audit->record('task', 'task.comment', $comment->id, 'CREATE', ['taskId' => $task->id]);

        return ApiResponse::created(self::comment($comment), 'Comment added');
    }

    // ── Helpers ────────────────────────────────────────────────────────────

    /** Filters shared by the list and the board. `assigneeId=me` = the caller. */
    /** GET /tasks/sprints: newest first. */
    public function sprints(): JsonResponse
    {
        $items = Sprint::query()->orderByDesc('start_date')->orderByDesc('created_at')->get()
            ->map(fn (Sprint $s) => [
                'id' => $s->id,
                'name' => $s->name,
                'goal' => $s->goal,
                'status' => strtolower($s->status),
                'startDate' => self::date($s->start_date),
                'endDate' => self::date($s->end_date),
            ])->values();

        return ApiResponse::ok($items);
    }

    private function filtered(Request $request): Builder
    {
        $query = Task::query();
        if ($projectId = $request->query('projectId')) {
            $query->where('project_id', $projectId);
        }
        if ($assignee = $request->query('assigneeId')) {
            $assignee === 'unassigned'
                ? $query->whereNull('assignee_id')
                : $query->where('assignee_id', $assignee === 'me' ? $request->user()->id : $assignee);
        }
        foreach (['priority' => Task::PRIORITIES, 'type' => Task::TYPES] as $param => $allowed) {
            $value = strtoupper((string) $request->query($param));
            if (in_array($value, $allowed, true)) {
                $query->where($param, $value);
            }
        }
        $this->applySearch($query, $request->query('search'), ['title']);
        if ($request->boolean('blocked')) {
            $query->whereHas('blockers', fn (Builder $q) => $q->where('status', '!=', 'done'));
        }
        if ($sprintId = $request->query('sprintId')) {
            $query->where('sprint_id', $sprintId);
        }
        if ($request->query('scope') === 'backlog') {
            $query->whereNull('sprint_id');
        }
        if ($labels = array_filter(array_map('trim', explode(',', (string) $request->query('labels'))))) {
            $query->where(function (Builder $q) use ($labels) {
                foreach ($labels as $label) {
                    $q->orWhereJsonContains('labels', $label);
                }
            });
        }
        if ($after = $request->date('dueAfter')) {
            $query->whereDate('due_date', '>=', $after);
        }
        if ($before = $request->date('dueBefore')) {
            $query->whereDate('due_date', '<=', $before);
        }
        if ($request->boolean('overdue')) {
            $query->whereDate('due_date', '<', today())->whereNull('completed_at');
        }
        if ($request->boolean('archived')) {
            $query->onlyTrashed();
        }
        if ($request->query('watching') === 'me') {
            $query->whereHas('watchers', fn (Builder $q) => $q->whereKey($request->user()->id));
        }
        // Waiting on an unfinished task: shown on the card.
        $query->withExists(['blockers as is_blocked' => fn (Builder $q) => $q->where('status', '!=', 'done')]);

        return $query;
    }

    /** @return array<string, mixed> one task with its checklist, links and watchers */
    private function detail(string $id, string $userId): array
    {
        $task = Task::with(['checklist', 'project:id,name,code', 'blockers', 'blocking', 'watchers:id,name'])
            ->withCount('comments')
            ->findOrFail($id);
        $link = fn (Task $t) => ['id' => $t->id, 'key' => 'TASK-'.$t->number, 'title' => $t->title, 'status' => $t->status];

        $task->setAttribute('is_blocked', $task->blockers->contains(fn (Task $t) => $t->status !== 'done'));

        return self::present($task) + [
            'projectName' => $task->project?->name,
            'commentCount' => $task->comments_count,
            'checklist' => $task->checklist->map(self::checklistItem(...))->values(),
            'blockedBy' => $task->blockers->sortBy('number')->map($link)->values(),
            'blocking' => $task->blocking->sortBy('number')->map($link)->values(),
            'watchers' => $task->watchers->sortBy('name')->map(fn ($u) => ['id' => $u->id, 'name' => $u->name])->values(),
            'watching' => $task->watchers->contains('id', $userId),
        ];
    }

    /** Does $from wait on $target, directly or through a chain of other tasks? */
    private function dependsOn(string $from, string $target): bool
    {
        $edges = [];
        foreach (DB::table('task_dependencies')->where('tenant_id', $this->tenantId())->get(['task_id', 'blocked_by_id']) as $e) {
            $edges[$e->task_id][] = $e->blocked_by_id;
        }
        $seen = [$from => true];
        $queue = [$from];
        while ($queue !== []) {
            foreach ($edges[array_shift($queue)] ?? [] as $next) {
                if ($next === $target) {
                    return true;
                }
                if (! isset($seen[$next])) {
                    $seen[$next] = true;
                    $queue[] = $next;
                }
            }
        }

        return false;
    }

    /**
     * Moves a task to `$position` in `$status` and renumbers that column so
     * positions stay dense. Done sets completed_at; leaving done clears it.
     */
    private function placeInColumn(Task $task, string $status, ?int $position): void
    {
        $siblings = Task::where('status', $status)
            ->whereKeyNot($task->id)
            ->orderBy('position')->orderBy('number')
            ->lockForUpdate()
            ->get();

        $position = $position === null ? $siblings->count() : min($position, $siblings->count());
        $ordered = $siblings->values()->all();
        array_splice($ordered, $position, 0, [$task]);

        foreach ($ordered as $index => $row) {
            if ($row->is($task)) {
                $task->position = $index;
            } elseif ($row->position !== $index) {
                $row->position = $index;
                $row->saveQuietly();
            }
        }
        $task->status = $status;
        $this->syncCompletion($task);
    }

    private function syncCompletion(Task $task): void
    {
        if ($task->status === 'done') {
            $task->completed_at ??= now();
        } else {
            $task->completed_at = null;
        }
    }

    private function snapshotAssignee(Task $task): void
    {
        if ($task->isDirty('assignee_id')) {
            $task->assignee_name = $task->assignee_id ? User::find($task->assignee_id)?->name : null;
        }
    }

    /** Retries once if two creates raced for the same task number. */
    private function withNumberRetry(callable $create): Task
    {
        try {
            return $create();
        } catch (QueryException $e) {
            if (! str_contains(strtolower($e->getMessage()), 'unique')) {
                throw $e;
            }

            return $create();
        }
    }

    /** @return array<string, mixed> */
    private function rules(bool $creating): array
    {
        $upperLower = fn (array $values) => Rule::in(array_merge($values, array_map('strtolower', $values)));

        return [
            'title' => [$creating ? 'required' : 'sometimes', 'string', 'min:1', 'max:200'],
            'description' => ['nullable', 'string', 'max:20000'],
            'type' => ['sometimes', 'string', $upperLower(Task::TYPES)],
            'status' => ['sometimes', 'string', Rule::in(Task::columnKeys())],
            'priority' => ['nullable', 'string', $upperLower(Task::PRIORITIES)],
            'projectId' => ['nullable', 'uuid', $this->inTenant('projects')],
            'assigneeId' => ['nullable', 'uuid', $this->tenantMember()],
            'storyPoints' => ['nullable', 'integer', 'min:0', 'max:1000'],
            'startDate' => ['nullable', 'date_format:Y-m-d'],
            'dueDate' => array_filter(['nullable', 'date_format:Y-m-d', request()->filled('startDate') ? 'after_or_equal:startDate' : null]),
            'labels' => ['sometimes', 'array', 'max:20'],
            'labels.*' => ['string', 'max:40'],
            'expectedUpdatedAt' => ['sometimes', 'date'],
        ];
    }

    private static function checklistItem(TaskChecklistItem $i): array
    {
        return ['id' => $i->id, 'text' => $i->text, 'done' => $i->done, 'position' => $i->position];
    }

    private static function comment(TaskComment $c): array
    {
        return [
            'id' => $c->id,
            'authorId' => $c->author_id,
            'authorName' => $c->author_name,
            'body' => $c->body,
            'createdAt' => $c->created_at?->toIso8601String(),
        ];
    }

    public static function present(Task $t): array
    {
        return [
            'id' => $t->id,
            'key' => 'TASK-'.$t->number,
            'title' => $t->title,
            'description' => $t->description,
            'type' => strtolower($t->type),
            'status' => $t->status,
            'priority' => $t->priority ? strtolower($t->priority) : null,
            'projectId' => $t->project_id,
            'sprintId' => $t->sprint_id,
            'assigneeId' => $t->assignee_id,
            'assigneeName' => $t->assignee_name,
            'storyPoints' => $t->story_points,
            'position' => $t->position,
            'startDate' => self::date($t->start_date),
            'dueDate' => self::date($t->due_date),
            'completedAt' => $t->completed_at?->toIso8601String(),
            'labels' => $t->labels ?? [],
            'blocked' => (bool) ($t->is_blocked ?? false),
            'createdAt' => $t->created_at?->toIso8601String(),
            'updatedAt' => $t->updated_at?->toIso8601String(),
        ];
    }
}
