<?php

namespace App\Http\Controllers\Api\Projects;

use App\Http\Controllers\Api\ApiController;
use App\Models\User;
use App\Models\WbsBaseline;
use App\Models\WbsDependency;
use App\Models\WbsEvent;
use App\Models\WbsMilestone;
use App\Models\WbsPlan;
use App\Models\WbsTask;
use App\Support\ApiResponse;
use App\Support\Notifier;
use App\Support\Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Work breakdown plans, ported from services/wbs-service.
 *
 * DRAFT/REJECTED → submit → IN_REVIEW → approve (baseline captured) | reject.
 * An approved plan can be reopened to DRAFT. Only DRAFT and REJECTED plans
 * are editable, and nobody decides on a plan they submitted.
 */
class WbsController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $query = WbsPlan::with('project:id,name')->withCount('tasks')
            ->withSum('tasks as total_minutes', 'minutes')->withSum('tasks as total_cost_cents', 'cost_cents');
        if ($project = $request->query('projectId')) {
            $query->where('project_id', $project);
        }
        $status = strtoupper(str_replace([' ', '-'], '_', (string) $request->query('status')));
        if (in_array($status, WbsPlan::STATUSES, true)) {
            $query->where('status', $status);
        }
        $this->applySearch($query, $request->query('search'), ['name']);
        Pagination::applySort($query, $request->query('sort') ?: '-updatedAt', ['name' => 'name', 'updatedAt' => 'updated_at', 'status' => 'status']);
        [$items, $meta] = Pagination::paginate($query, $request, self::presentPlan(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function show(string $id): JsonResponse
    {
        $plan = WbsPlan::with(['project:id,name', 'tasks', 'milestones', 'dependencies', 'baselines', 'events'])->findOrFail($id);
        $tasks = $plan->tasks;
        $plan->setAttribute('tasks_count', $tasks->count());
        $plan->setAttribute('total_minutes', $tasks->sum('minutes'));
        $plan->setAttribute('total_cost_cents', $tasks->sum('cost_cents'));
        $deps = $plan->dependencies->groupBy('to_task_id');

        return ApiResponse::ok(self::presentPlan($plan) + [
            'milestones' => $plan->milestones->map(fn (WbsMilestone $m) => [
                'id' => $m->id, 'name' => $m->name, 'dueDate' => self::date($m->due_date),
                'taskCount' => $tasks->where('milestone_id', $m->id)->count(),
                'progress' => self::progress($tasks->where('milestone_id', $m->id)),
            ])->values(),
            'tasks' => $tasks->map(fn (WbsTask $t) => [
                'id' => $t->id, 'wbsCode' => $t->wbs_code, 'name' => $t->name, 'milestoneId' => $t->milestone_id, 'parentId' => $t->parent_id,
                'ownerId' => $t->owner_id, 'ownerName' => $t->owner_name, 'status' => strtolower($t->status),
                'minutes' => $t->minutes, 'costCents' => $t->cost_cents, 'startDate' => self::date($t->start_date), 'endDate' => self::date($t->end_date),
                'dependsOn' => ($deps[$t->id] ?? collect())->map(fn (WbsDependency $d) => ['id' => $d->id, 'taskId' => $d->from_task_id, 'type' => $d->type])->values(),
            ])->values(),
            'baselines' => $plan->baselines->map(fn (WbsBaseline $b) => [
                'id' => $b->id, 'label' => $b->label, 'totalMinutes' => $b->total_minutes, 'totalCostCents' => $b->total_cost_cents,
                'taskCount' => $b->task_count, 'createdAt' => $b->created_at?->toIso8601String(),
            ])->values(),
            'events' => $plan->events->take(50)->map(fn (WbsEvent $e) => [
                'action' => $e->action, 'detail' => $e->detail, 'actorName' => $e->actor_name, 'createdAt' => $e->created_at?->toIso8601String(),
            ])->values(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->planRules(false));
        $plan = DB::transaction(function () use ($data, $request) {
            $plan = WbsPlan::create($this->planColumns($data) + ['created_by' => $request->user()->id]);
            $this->event($plan, 'created', 'Plan created');

            return $plan;
        });
        $this->audit->record('wbs', 'wbs.plan', $plan->id, 'CREATE');

        return $this->show($plan->id)->setStatusCode(201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $plan = $this->editable($id);
        $this->assertNotStale($plan, $request);
        $plan->update($this->planColumns($request->validate($this->planRules(true))));
        $this->event($plan, 'updated', 'Plan details updated');
        $this->audit->record('wbs', 'wbs.plan', $plan->id, 'UPDATE', $this->auditMeta($request));

        return $this->show($plan->id);
    }

    public function destroy(string $id): JsonResponse
    {
        $plan = WbsPlan::findOrFail($id);
        if ($plan->status === 'IN_REVIEW') {
            throw new ConflictHttpException('This plan is waiting for a decision. Ask the approver to reject it first.');
        }
        $plan->delete();
        $this->audit->record('wbs', 'wbs.plan', $plan->id, 'DELETE');

        return ApiResponse::ok(null, 'Plan deleted');
    }

    // ── Milestones ─────────────────────────────────────────────────────────

    public function storeMilestone(Request $request, string $id): JsonResponse
    {
        $plan = $this->editable($id);
        $data = $request->validate(['name' => ['required', 'string', 'max:160'], 'dueDate' => ['nullable', 'date_format:Y-m-d']]);
        WbsMilestone::create(['plan_id' => $plan->id, 'name' => trim($data['name']), 'due_date' => $data['dueDate'] ?? null, 'sort_order' => WbsMilestone::where('plan_id', $plan->id)->count()]);
        $this->event($plan, 'milestone', "Milestone added: {$data['name']}");
        $this->audit->record('wbs', 'wbs.milestone', $plan->id, 'CREATE');

        return $this->show($plan->id);
    }

    public function updateMilestone(Request $request, string $id, string $milestoneId): JsonResponse
    {
        $plan = $this->editable($id);
        $m = WbsMilestone::where('plan_id', $plan->id)->findOrFail($milestoneId);
        $data = $request->validate(['name' => ['sometimes', 'string', 'max:160'], 'dueDate' => ['nullable', 'date_format:Y-m-d']]);
        $m->update($this->toColumns($data, ['name' => 'name', 'dueDate' => 'due_date']));
        $this->audit->record('wbs', 'wbs.milestone', $m->id, 'UPDATE');

        return $this->show($plan->id);
    }

    public function destroyMilestone(string $id, string $milestoneId): JsonResponse
    {
        $plan = $this->editable($id);
        $m = WbsMilestone::where('plan_id', $plan->id)->findOrFail($milestoneId);
        $m->delete(); // its tasks stay, without a milestone
        $this->event($plan, 'milestone', "Milestone removed: {$m->name}");
        $this->audit->record('wbs', 'wbs.milestone', $m->id, 'DELETE');

        return $this->show($plan->id);
    }

    // ── Tasks ──────────────────────────────────────────────────────────────

    public function storeTask(Request $request, string $id): JsonResponse
    {
        $plan = $this->editable($id);
        $data = $request->validate($this->taskRules($plan, false));
        $columns = $this->taskColumns($data);
        $this->assertTaskDates($columns);
        $task = WbsTask::create($columns + ['plan_id' => $plan->id, 'sort_order' => WbsTask::where('plan_id', $plan->id)->count()]);
        $this->event($plan, 'task', "Task added: {$task->name}");
        $this->audit->record('wbs', 'wbs.task', $task->id, 'CREATE', ['planId' => $plan->id]);

        return $this->show($plan->id);
    }

    public function updateTask(Request $request, string $id, string $taskId): JsonResponse
    {
        $plan = $this->editable($id);
        $task = WbsTask::where('plan_id', $plan->id)->findOrFail($taskId);
        $data = $request->validate($this->taskRules($plan, true));
        if (($data['parentId'] ?? null) !== null && $this->isDescendantOrSelf($data['parentId'], $task->id)) {
            throw ValidationException::withMessages(['parentId' => 'A task cannot sit under itself or one of its sub-tasks.']);
        }
        $columns = $this->taskColumns($data);
        $this->assertTaskDates($columns + ['start_date' => $task->start_date?->toDateString(), 'end_date' => $task->end_date?->toDateString()]);
        $task->update($columns);
        $this->audit->record('wbs', 'wbs.task', $task->id, 'UPDATE', $this->auditMeta($request));

        return $this->show($plan->id);
    }

    public function destroyTask(string $id, string $taskId): JsonResponse
    {
        $plan = $this->editable($id);
        $task = WbsTask::where('plan_id', $plan->id)->findOrFail($taskId);
        $task->delete(); // sub-tasks and dependencies cascade
        $this->event($plan, 'task', "Task removed: {$task->name}");
        $this->audit->record('wbs', 'wbs.task', $task->id, 'DELETE');

        return $this->show($plan->id);
    }

    /** Prerequisite → dependent. Cycles are refused (Node only refused self-links). */
    public function storeDependency(Request $request, string $id): JsonResponse
    {
        $plan = $this->editable($id);
        $data = $request->validate([
            'fromTaskId' => ['required', 'uuid', Rule::exists('wbs_tasks', 'id')->where('plan_id', $plan->id)],
            'toTaskId' => ['required', 'uuid', 'different:fromTaskId', Rule::exists('wbs_tasks', 'id')->where('plan_id', $plan->id)],
            'type' => ['sometimes', Rule::in(WbsDependency::TYPES)],
        ], ['toTaskId.different' => 'A task cannot depend on itself.', '*.exists' => 'Both tasks must be in this plan.']);
        if (WbsDependency::where('from_task_id', $data['fromTaskId'])->where('to_task_id', $data['toTaskId'])->exists()) {
            throw new ConflictHttpException('That dependency already exists.');
        }
        if ($this->reaches($plan->id, $data['toTaskId'], $data['fromTaskId'])) {
            throw ValidationException::withMessages(['toTaskId' => 'That would create a circular dependency.']);
        }
        WbsDependency::create(['plan_id' => $plan->id, 'from_task_id' => $data['fromTaskId'], 'to_task_id' => $data['toTaskId'], 'type' => $data['type'] ?? 'FS']);
        $this->audit->record('wbs', 'wbs.dependency', $plan->id, 'CREATE');

        return $this->show($plan->id);
    }

    public function destroyDependency(string $id, string $dependencyId): JsonResponse
    {
        $plan = $this->editable($id);
        WbsDependency::where('plan_id', $plan->id)->findOrFail($dependencyId)->delete();
        $this->audit->record('wbs', 'wbs.dependency', $dependencyId, 'DELETE');

        return $this->show($plan->id);
    }

    // ── Approval ───────────────────────────────────────────────────────────

    public function submit(Request $request, string $id): JsonResponse
    {
        $plan = WbsPlan::findOrFail($id);
        if (! in_array($plan->status, ['DRAFT', 'REJECTED'], true)) {
            throw new ConflictHttpException('Only a draft or rejected plan can be submitted.');
        }
        if (! WbsTask::where('plan_id', $plan->id)->exists()) {
            throw ValidationException::withMessages(['plan' => 'Add at least one task before submitting.']);
        }
        $plan->forceFill(['status' => 'IN_REVIEW', 'submitted_by' => $request->user()->id, 'submitted_at' => now(), 'decided_by' => null, 'decided_at' => null, 'decision_note' => null])->save();
        $this->event($plan, 'submitted', 'Submitted for approval');
        $this->audit->record('wbs', 'wbs.plan', $plan->id, 'SUBMIT');

        return $this->show($plan->id);
    }

    public function decide(Request $request, string $id, string $decision): JsonResponse
    {
        $plan = WbsPlan::findOrFail($id);
        $data = $request->validate(['note' => [$decision === 'reject' ? 'required' : 'nullable', 'string', 'max:1000']], ['note.required' => 'Say why the plan is rejected.']);
        if ($plan->status !== 'IN_REVIEW') {
            throw new ConflictHttpException('Only a plan in review can be approved or rejected.');
        }
        if ($plan->submitted_by === $request->user()->id) {
            throw new ConflictHttpException('You submitted this plan; someone else has to decide on it.');
        }
        $status = $decision === 'approve' ? 'APPROVED' : 'REJECTED';
        DB::transaction(function () use ($plan, $status, $data, $request) {
            $plan->forceFill(['status' => $status, 'decided_by' => $request->user()->id, 'decided_at' => now(), 'decision_note' => $data['note'] ?? null])->save();
            $this->event($plan, strtolower($status), $data['note'] ?? ($status === 'APPROVED' ? 'Approved' : 'Rejected'));
            if ($status === 'APPROVED') {
                $totals = WbsTask::where('plan_id', $plan->id)->selectRaw('COUNT(*) c, COALESCE(SUM(minutes),0) m, COALESCE(SUM(cost_cents),0) k')->first();
                WbsBaseline::create([
                    'plan_id' => $plan->id, 'label' => $plan->version ? "Approved {$plan->version}" : 'Approved baseline',
                    'total_minutes' => (int) $totals->m, 'total_cost_cents' => (int) $totals->k, 'task_count' => (int) $totals->c,
                    'captured_by' => $request->user()->id,
                ]);
            }
        });
        Notifier::send($plan->submitted_by, 'wbs', "WBS plan {$plan->name} ".strtolower($status), $data['note'] ?? null, "/wbs/{$plan->id}");
        $this->audit->record('wbs', 'wbs.plan', $plan->id, strtoupper($decision));

        return $this->show($plan->id);
    }

    public function reopen(string $id): JsonResponse
    {
        $plan = WbsPlan::findOrFail($id);
        if ($plan->status !== 'APPROVED') {
            throw new ConflictHttpException('Only an approved plan can be reopened.');
        }
        $plan->forceFill(['status' => 'DRAFT'])->save();
        $this->event($plan, 'reopened', 'Reopened for changes; the approved baseline is kept');
        $this->audit->record('wbs', 'wbs.plan', $plan->id, 'REOPEN');

        return $this->show($plan->id);
    }

    // ── Internals ──────────────────────────────────────────────────────────

    private function editable(string $id): WbsPlan
    {
        $plan = WbsPlan::findOrFail($id);
        if (! in_array($plan->status, ['DRAFT', 'REJECTED'], true)) {
            throw new ConflictHttpException($plan->status === 'IN_REVIEW' ? 'This plan is in review and locked.' : 'This plan is approved. Reopen it to make changes.');
        }

        return $plan;
    }

    private function event(WbsPlan $plan, string $action, ?string $detail): void
    {
        $user = request()->user();
        WbsEvent::create(['plan_id' => $plan->id, 'action' => $action, 'detail' => $detail ? mb_substr($detail, 0, 1000) : null, 'actor_id' => $user?->id, 'actor_name' => $user?->name]);
    }

    /** Is $target reachable from $start following prerequisite → dependent edges? */
    private function reaches(string $planId, string $start, string $target): bool
    {
        $edges = WbsDependency::where('plan_id', $planId)->get(['from_task_id', 'to_task_id'])->groupBy('from_task_id');
        $stack = [$start];
        $seen = [];
        while ($stack) {
            $node = array_pop($stack);
            if ($node === $target) {
                return true;
            }
            if (isset($seen[$node])) {
                continue;
            }
            $seen[$node] = true;
            foreach ($edges[$node] ?? [] as $e) {
                $stack[] = $e->to_task_id;
            }
        }

        return false;
    }

    private function isDescendantOrSelf(string $candidate, string $taskId): bool
    {
        for ($id = $candidate, $hops = 0; $id && $hops < 50; $hops++) {
            if ($id === $taskId) {
                return true;
            }
            $id = WbsTask::whereKey($id)->value('parent_id');
        }

        return false;
    }

    /** @param array<string, mixed> $columns */
    private function assertTaskDates(array $columns): void
    {
        if (! empty($columns['start_date']) && ! empty($columns['end_date']) && $columns['end_date'] < $columns['start_date']) {
            throw ValidationException::withMessages(['endDate' => 'The end date is before the start date.']);
        }
    }

    /** @return array<string, mixed> */
    private function planRules(bool $partial): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'name' => [$req, 'string', 'max:160'],
            'projectId' => ['nullable', 'uuid', $this->inTenant('projects')],
            'version' => ['nullable', 'string', 'max:40'],
            'currency' => [$req, 'string', 'size:3'],
            'startDate' => ['nullable', 'date_format:Y-m-d'],
            'endDate' => ['nullable', 'date_format:Y-m-d', Rule::when(! $partial && request()->filled('startDate'), 'after_or_equal:startDate')],
        ];
    }

    /** @param array<string, mixed> $data */
    private function planColumns(array $data): array
    {
        $columns = $this->toColumns($data, ['name' => 'name', 'projectId' => 'project_id', 'version' => 'version', 'currency' => 'currency', 'startDate' => 'start_date', 'endDate' => 'end_date']);
        if (isset($columns['currency'])) {
            $columns['currency'] = strtoupper($columns['currency']);
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private function taskRules(WbsPlan $plan, bool $partial): array
    {
        return [
            'name' => [$partial ? 'sometimes' : 'required', 'string', 'max:200'],
            'wbsCode' => ['nullable', 'string', 'max:20'],
            'milestoneId' => ['nullable', 'uuid', Rule::exists('wbs_milestones', 'id')->where('plan_id', $plan->id)],
            'parentId' => ['nullable', 'uuid', Rule::exists('wbs_tasks', 'id')->where('plan_id', $plan->id)],
            'ownerId' => ['nullable', 'uuid', $this->tenantMember()],
            'status' => ['sometimes', 'string'],
            'minutes' => ['sometimes', 'integer', 'min:0', 'max:10000000'],
            'costCents' => ['sometimes', 'integer', 'min:0', 'max:100000000000'],
            'startDate' => ['nullable', 'date_format:Y-m-d'],
            'endDate' => ['nullable', 'date_format:Y-m-d'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function taskColumns(array $data): array
    {
        $columns = $this->toColumns($data, [
            'name' => 'name', 'wbsCode' => 'wbs_code', 'milestoneId' => 'milestone_id', 'parentId' => 'parent_id', 'status' => 'status',
            'minutes' => 'minutes', 'costCents' => 'cost_cents', 'startDate' => 'start_date', 'endDate' => 'end_date',
        ]);
        if (isset($columns['status']) && ! in_array($columns['status'], WbsTask::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => 'Status must be not started, in progress, done or blocked.']);
        }
        if (array_key_exists('ownerId', $data)) {
            $columns['owner_id'] = $data['ownerId'];
            $columns['owner_name'] = $data['ownerId'] ? User::find($data['ownerId'])?->name : null;
        }

        return $columns;
    }

    /** Share of tasks done, weighted by planned minutes (by count when none are estimated). */
    private static function progress($tasks): int
    {
        $total = $tasks->sum('minutes');
        if ($tasks->isEmpty()) {
            return 0;
        }
        if ($total === 0) {
            return (int) round(100 * $tasks->where('status', 'DONE')->count() / $tasks->count());
        }

        return (int) round(100 * $tasks->where('status', 'DONE')->sum('minutes') / $total);
    }

    /** @return array<string, mixed> */
    private static function presentPlan(WbsPlan $p): array
    {
        return [
            'id' => $p->id, 'name' => $p->name, 'version' => $p->version, 'status' => strtolower($p->status), 'currency' => $p->currency,
            'projectId' => $p->project_id, 'projectName' => $p->project?->name,
            'startDate' => self::date($p->start_date), 'endDate' => self::date($p->end_date),
            'taskCount' => (int) ($p->tasks_count ?? 0), 'totalMinutes' => (int) ($p->total_minutes ?? 0), 'totalCostCents' => (int) ($p->total_cost_cents ?? 0),
            'submittedAt' => $p->submitted_at?->toIso8601String(), 'decidedAt' => $p->decided_at?->toIso8601String(), 'decisionNote' => $p->decision_note,
            'updatedAt' => $p->updated_at?->toIso8601String(),
        ];
    }
}
