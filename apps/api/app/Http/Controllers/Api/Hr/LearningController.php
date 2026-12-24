<?php

namespace App\Http\Controllers\Api\Hr;

use App\Http\Controllers\Api\ApiController;
use App\Models\Employee;
use App\Models\EmployeeSkill;
use App\Models\JobRole;
use App\Models\LearningItem;
use App\Models\SkillEndorsement;
use App\Support\ApiResponse;
use App\Support\Notifier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Skills & learning, ported from services/talentory-service.
 *
 * Skills themselves stay on the employee profile (HR round). This adds
 * endorsements from colleagues, job roles with the skills they expect, a gap
 * report (role expectation vs the employee's real skill levels), and a
 * learning plan per person that their manager or HR can add to.
 */
class LearningController extends ApiController
{
    // ── Learning plan ──────────────────────────────────────────────────────

    public function items(Request $request): JsonResponse
    {
        $data = $request->validate(['userId' => ['nullable', 'uuid']]);
        $userId = $data['userId'] ?? $request->user()->id;
        $this->assertCanManageFor($userId, read: true);
        $items = LearningItem::where('user_id', $userId)
            ->orderByRaw("CASE status WHEN 'IN_PROGRESS' THEN 0 WHEN 'NOT_STARTED' THEN 1 ELSE 2 END")
            ->orderBy('due_date')->latest('created_at')->get();

        return ApiResponse::ok($items->map(self::present(...))->values());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->rules(false) + ['userId' => ['nullable', 'uuid', $this->tenantMember()]]);
        $userId = $data['userId'] ?? $request->user()->id;
        $self = $userId === $request->user()->id;
        if (! $self) {
            $this->assertCanManageFor($userId);
        }
        $item = LearningItem::create($this->columns($data) + [
            'user_id' => $userId,
            'assigned_by' => $self ? null : $request->user()->id,
            'assigned_by_name' => $self ? null : $request->user()->name,
        ]);
        $this->syncCompletion($item);
        if (! $self) {
            Notifier::send($userId, 'learning', "Added to your learning plan: {$item->title}", null, '/learning');
        }
        $this->audit->record('learning', 'learning.item', $item->id, 'CREATE', ['userId' => $userId]);

        return ApiResponse::created(self::present($item->refresh()), 'Added to the learning plan');
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $item = $this->editable($request, $id);
        $this->assertNotStale($item, $request);
        $item->fill($this->columns($request->validate($this->rules(true))));
        $this->syncCompletion($item);
        $this->audit->record('learning', 'learning.item', $item->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::present($item), 'Saved');
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $item = $this->editable($request, $id);
        $item->delete();
        $this->audit->record('learning', 'learning.item', $item->id, 'DELETE');

        return ApiResponse::ok(null, 'Removed');
    }

    // ── Endorsements ───────────────────────────────────────────────────────

    /** Skills of one employee with endorsement counts and whether I endorsed each. */
    public function employeeSkills(Request $request, string $employeeId): JsonResponse
    {
        $employee = Employee::with('skills', 'jobRole')->findOrFail($employeeId);
        $endorsements = SkillEndorsement::where('employee_id', $employee->id)->get()->groupBy('skill');
        $me = $request->user()->id;

        return ApiResponse::ok([
            'employeeId' => $employee->id,
            'canEndorse' => $employee->user_id !== $me,
            'skills' => $employee->skills->sortByDesc('level')->map(function (EmployeeSkill $s) use ($endorsements, $me) {
                $list = $endorsements->get(mb_strtolower($s->name), collect());

                return [
                    'name' => $s->name,
                    'level' => $s->level,
                    'endorsements' => $list->count(),
                    'endorsedByMe' => $list->contains('endorser_id', $me),
                    'endorsers' => $list->pluck('endorser_name')->filter()->take(10)->values(),
                ];
            })->values(),
        ]);
    }

    public function endorse(Request $request, string $employeeId): JsonResponse
    {
        $employee = Employee::with('skills')->findOrFail($employeeId);
        $data = $request->validate(['skill' => ['required', 'string', 'max:60']]);
        $skill = mb_strtolower(trim($data['skill']));
        if ($employee->user_id === $request->user()->id) {
            throw ValidationException::withMessages(['skill' => 'You cannot endorse your own skills.']);
        }
        if (! $employee->skills->contains(fn (EmployeeSkill $s) => mb_strtolower($s->name) === $skill)) {
            throw ValidationException::withMessages(['skill' => "{$employee->name} does not list that skill."]);
        }
        $exists = SkillEndorsement::where('employee_id', $employee->id)->where('skill', $skill)->where('endorser_id', $request->user()->id)->exists();
        if ($exists) {
            throw new ConflictHttpException('You have already endorsed this skill.');
        }
        SkillEndorsement::create(['employee_id' => $employee->id, 'skill' => $skill, 'endorser_id' => $request->user()->id, 'endorser_name' => $request->user()->name]);
        if ($employee->user_id) {
            Notifier::send($employee->user_id, 'learning', "{$request->user()->name} endorsed you for {$data['skill']}", null, "/hr/employees/{$employee->id}");
        }
        $this->audit->record('learning', 'learning.endorsement', null, 'CREATE', ['employeeId' => $employee->id, 'skill' => $skill]);

        return $this->employeeSkills($request, $employee->id);
    }

    public function unendorse(Request $request, string $employeeId): JsonResponse
    {
        $data = $request->validate(['skill' => ['required', 'string', 'max:60']]);
        $deleted = SkillEndorsement::where('employee_id', $employeeId)->where('skill', mb_strtolower(trim($data['skill'])))
            ->where('endorser_id', $request->user()->id)->delete();
        if (! $deleted) {
            throw new NotFoundHttpException('You have not endorsed this skill.');
        }
        $this->audit->record('learning', 'learning.endorsement', null, 'DELETE', ['employeeId' => $employeeId]);

        return $this->employeeSkills($request, $employeeId);
    }

    // ── Job roles + gaps ───────────────────────────────────────────────────

    public function roles(): JsonResponse
    {
        $roles = JobRole::withCount('employees')->orderBy('name')->get();

        return ApiResponse::ok($roles->map(self::presentRole(...))->values());
    }

    public function storeRole(Request $request): JsonResponse
    {
        $role = JobRole::create($this->roleColumns($request->validate($this->roleRules(null))));
        $this->audit->record('learning', 'learning.role', $role->id, 'CREATE');

        return ApiResponse::created(self::presentRole($role->loadCount('employees')), 'Role created');
    }

    public function updateRole(Request $request, string $id): JsonResponse
    {
        $role = JobRole::findOrFail($id);
        $role->update($this->roleColumns($request->validate($this->roleRules($role))));
        $this->audit->record('learning', 'learning.role', $role->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentRole($role->loadCount('employees')), 'Role saved');
    }

    public function destroyRole(string $id): JsonResponse
    {
        $role = JobRole::findOrFail($id);
        $role->delete(); // employees.job_role_id → null
        $this->audit->record('learning', 'learning.role', $role->id, 'DELETE');

        return ApiResponse::ok(null, 'Role deleted');
    }

    public function assignRole(Request $request, string $employeeId): JsonResponse
    {
        $employee = Employee::findOrFail($employeeId);
        $data = $request->validate(['jobRoleId' => ['nullable', 'uuid', $this->inTenant('job_roles')]]);
        $employee->forceFill(['job_role_id' => $data['jobRoleId']])->save();
        $this->audit->record('learning', 'learning.role', $data['jobRoleId'], 'ASSIGN', ['employeeId' => $employee->id]);

        return $this->gaps($request, $employee->id);
    }

    /** The employee's role expectations against their real skill levels. */
    public function gaps(Request $request, string $employeeId): JsonResponse
    {
        $employee = Employee::with('skills', 'jobRole')->findOrFail($employeeId);
        $have = $employee->skills->mapWithKeys(fn (EmployeeSkill $s) => [mb_strtolower($s->name) => $s->level]);
        $rows = collect($employee->jobRole?->required_skills ?? [])->map(function (array $r) use ($have) {
            $current = $have[mb_strtolower($r['name'])] ?? 0;

            return ['skill' => $r['name'], 'required' => (int) $r['level'], 'current' => $current, 'gap' => max(0, (int) $r['level'] - $current)];
        })->sortByDesc('gap')->values();

        return ApiResponse::ok([
            'employeeId' => $employee->id,
            'jobRoleId' => $employee->job_role_id,
            'jobRoleName' => $employee->jobRole?->name,
            'skills' => $rows,
            'met' => $rows->where('gap', 0)->count(),
            'total' => $rows->count(),
        ]);
    }

    // ── Internals ──────────────────────────────────────────────────────────

    /** Me, my direct reports (through the directory), or anyone with learning.manage. */
    private function assertCanManageFor(string $userId, bool $read = false): void
    {
        $me = request()->user();
        if ($userId === $me->id || $this->allows('learning.manage')) {
            return;
        }
        $mine = Employee::where('user_id', $me->id)->first();
        if ($mine && Employee::where('manager_id', $mine->id)->where('user_id', $userId)->exists()) {
            return;
        }
        throw new AccessDeniedHttpException($read ? "You can see only your own and your direct reports' learning plans." : 'You can add to the learning plans of your direct reports only.');
    }

    private function editable(Request $request, string $id): LearningItem
    {
        $item = LearningItem::findOr($id, fn () => throw new NotFoundHttpException('Item not found.'));
        try {
            $this->assertCanManageFor($item->user_id);
        } catch (AccessDeniedHttpException) {
            throw new NotFoundHttpException('Item not found.');
        }

        return $item;
    }

    private function syncCompletion(LearningItem $item): void
    {
        if ($item->isDirty('progress') && ! $item->isDirty('status')) {
            $item->status = $item->progress >= 100 ? 'COMPLETED' : ($item->progress > 0 ? 'IN_PROGRESS' : $item->status);
        }
        if ($item->status === 'COMPLETED') {
            $item->progress = 100;
            $item->completed_at ??= now();
        } else {
            $item->completed_at = null;
        }
        $item->save();
    }

    /** @return array<string, mixed> */
    private function rules(bool $partial): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'title' => [$req, 'string', 'max:200'],
            'type' => ['sometimes', 'string'],
            'url' => ['nullable', 'url:https,http', 'max:500'],
            'skill' => ['nullable', 'string', 'max:60'],
            'status' => ['sometimes', 'string'],
            'progress' => ['sometimes', 'integer', 'between:0,100'],
            'durationHours' => ['nullable', 'integer', 'between:1,2000'],
            'dueDate' => ['nullable', 'date_format:Y-m-d'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function columns(array $data): array
    {
        $columns = $this->toColumns($data, ['title' => 'title', 'type' => 'type', 'url' => 'url', 'skill' => 'skill', 'status' => 'status', 'progress' => 'progress', 'durationHours' => 'duration_hours', 'dueDate' => 'due_date']);
        if (isset($columns['type']) && ! in_array($columns['type'], LearningItem::TYPES, true)) {
            throw ValidationException::withMessages(['type' => 'Type must be course, book, certification, mentoring or other.']);
        }
        if (isset($columns['status']) && ! in_array($columns['status'], LearningItem::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => 'Status must be not started, in progress or completed.']);
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private function roleRules(?JobRole $role): array
    {
        return [
            'name' => [$role ? 'sometimes' : 'required', 'string', 'max:120', Rule::unique('job_roles', 'name')->where('tenant_id', $this->tenantId())->ignore($role?->id)],
            'level' => ['nullable', 'string', 'max:40'],
            'description' => ['nullable', 'string', 'max:1000'],
            'requiredSkills' => ['sometimes', 'array', 'max:30'],
            'requiredSkills.*.name' => ['required', 'string', 'max:60', 'distinct:ignore_case'],
            'requiredSkills.*.level' => ['required', 'integer', 'between:1,5'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function roleColumns(array $data): array
    {
        $columns = $this->toColumns($data, ['name' => 'name', 'level' => 'level', 'description' => 'description']);
        if (array_key_exists('requiredSkills', $data)) {
            $columns['required_skills'] = collect($data['requiredSkills'])->map(fn ($s) => ['name' => trim($s['name']), 'level' => (int) $s['level']])->values()->all();
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private static function present(LearningItem $i): array
    {
        return [
            'id' => $i->id,
            'userId' => $i->user_id,
            'title' => $i->title,
            'type' => strtolower($i->type),
            'url' => $i->url,
            'skill' => $i->skill,
            'status' => strtolower($i->status),
            'progress' => $i->progress,
            'durationHours' => $i->duration_hours,
            'dueDate' => self::date($i->due_date),
            'completedAt' => $i->completed_at?->toIso8601String(),
            'assignedByName' => $i->assigned_by_name,
            'updatedAt' => $i->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentRole(JobRole $r): array
    {
        return [
            'id' => $r->id,
            'name' => $r->name,
            'level' => $r->level,
            'description' => $r->description,
            'requiredSkills' => $r->required_skills ?? [],
            'employeeCount' => $r->employees_count ?? null,
        ];
    }
}
