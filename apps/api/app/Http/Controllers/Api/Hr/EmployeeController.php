<?php

namespace App\Http\Controllers\Api\Hr;

use App\Http\Controllers\Api\ApiController;
use App\Models\Department;
use App\Models\Employee;
use App\Models\EmployeeFeedback;
use App\Models\EmployeeReview;
use App\Models\EmployeeSkill;
use App\Models\EmployeeTimelineEvent;
use App\Models\Project;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Throwable;

/**
 * Ported from services/employee-service (employees controller + service).
 *
 * Not ported: CSV import/export, custom fields, capacity planning, the
 *
 * @mention picker endpoint and the internal review roster.
 */
class EmployeeController extends ApiController
{
    private const FIELDS = [
        'userId' => 'user_id', 'firstName' => 'first_name', 'lastName' => 'last_name', 'name' => 'name',
        'email' => 'email', 'phone' => 'phone', 'title' => 'title', 'departmentId' => 'department_id',
        'location' => 'location', 'employmentType' => 'employment_type', 'status' => 'status',
        'managerId' => 'manager_id', 'allocationPct' => 'allocation_pct', 'billable' => 'billable', 'joinedAt' => 'joined_at',
    ];

    private const SORTABLE = [
        'name' => 'name', 'title' => 'title', 'status' => 'status', 'location' => 'location',
        'allocationPct' => 'allocation_pct', 'rating' => 'rating', 'joinedAt' => 'joined_at',
        'createdAt' => 'created_at', 'updatedAt' => 'updated_at',
    ];

    private const BULK_ACTIONS = ['change-status', 'change-department', 'set-manager', 'delete'];

    private const BULK_LIMIT = 200;

    public function index(Request $request): JsonResponse
    {
        $query = Employee::query()->with(['department', 'skills']);

        foreach (['status' => Employee::STATUSES, 'employmentType' => Employee::EMPLOYMENT_TYPES] as $param => $allowed) {
            $value = self::enumKey((string) $request->query($param));
            if (in_array($value, $allowed, true)) {
                $query->where($param === 'status' ? 'status' : 'employment_type', $value);
            }
        }
        if ($departmentId = $request->query('departmentId')) {
            $departmentId === 'none' ? $query->whereNull('department_id') : $query->where('department_id', $departmentId);
        }
        if ($managerId = $request->query('managerId')) {
            $managerId === 'none' ? $query->whereNull('manager_id') : $query->where('manager_id', $managerId);
        }
        if ($skill = trim((string) $request->query('skill'))) {
            $query->whereHas('skills', fn ($q) => $q->whereRaw('LOWER(name) = ?', [mb_strtolower($skill)]));
        }
        $this->applySearch($query, $request->query('search'), ['name', 'email', 'title']);
        Pagination::applySort($query, $request->query('sort') ?: 'name', self::SORTABLE);

        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** Distinct skill names in use, for the directory's skill filter. */
    public function skills(): JsonResponse
    {
        $names = EmployeeSkill::query()
            ->whereHas('employee')
            ->pluck('name')
            // Sorted here, not in SQL, so case ties order the same on every database.
            ->sort(fn (string $a, string $b) => strcasecmp($a, $b) ?: strcmp($a, $b))
            ->unique(fn (string $n) => mb_strtolower($n))
            ->values();

        return ApiResponse::ok($names);
    }

    public function store(Request $request): JsonResponse
    {
        $this->normalize($request);
        $data = $request->validate($this->rules(null));

        $employee = DB::transaction(function () use ($data, $request) {
            $employee = new Employee($this->toColumns($data, self::FIELDS));
            $employee->created_by = $request->user()->id;
            $this->snapshotManager($employee);
            $employee->save();
            if (array_key_exists('skills', $data)) {
                $this->syncSkills($employee, $data['skills']);
            }
            $this->event($employee, 'joined', 'Joined'.($employee->title ? " as {$employee->title}" : ''), null, $employee->joined_at);

            return $employee;
        });

        $this->audit->record('employee', 'employee.employee', $employee->id, 'CREATE', $this->auditMeta($request));

        return ApiResponse::created(self::present($this->load($employee->id)), 'Employee added');
    }

    public function show(string $id): JsonResponse
    {
        $employee = $this->load($id);

        return ApiResponse::ok(self::present($employee) + [
            'manager' => $employee->manager ? self::brief($employee->manager) : null,
            'reports' => $employee->reports()->orderBy('name')->get()->map(self::brief(...)),
            'linkedUserName' => $employee->user_id ? DB::table('users')->where('id', $employee->user_id)->value('name') : null,
        ]);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $employee = Employee::findOrFail($id);
        $this->normalize($request);
        $data = $request->validate($this->rules($employee));
        $this->assertNotStale($employee, $request);

        DB::transaction(function () use ($employee, $data) {
            $this->applyChanges($employee, $this->toColumns($data, self::FIELDS));
            if (array_key_exists('skills', $data)) {
                $this->syncSkills($employee, $data['skills']);
                $employee->touch();
            }
        });
        $this->audit->record('employee', 'employee.employee', $employee->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::present($this->load($id)), 'Employee updated');
    }

    public function destroy(string $id): JsonResponse
    {
        $employee = Employee::findOrFail($id);
        $released = DB::transaction(fn () => $this->remove($employee));
        $this->audit->record('employee', 'employee.employee', $employee->id, 'DELETE', ['releasedReports' => $released]);

        return ApiResponse::ok(['releasedReports' => $released], 'Employee removed');
    }

    /**
     * One action across a selection. Every item goes through the same path as
     * a single edit (timeline, audit), and a failing item is reported rather
     * than rolling the whole run back.
     */
    public function bulk(Request $request): JsonResponse
    {
        $data = $request->validate([
            'action' => ['required', Rule::in(self::BULK_ACTIONS)],
            'ids' => ['required', 'array', 'min:1', 'max:'.self::BULK_LIMIT],
            'ids.*' => ['uuid', 'distinct'],
            'params' => ['sometimes', 'array'],
        ]);
        // Holding employee.update (the route's permission) must not let a caller
        // bulk-delete the directory.
        if ($data['action'] === 'delete' && ! $this->allows('employee.delete')) {
            throw new AccessDeniedHttpException('Missing required permission: employee.delete');
        }

        $params = $data['params'] ?? [];
        $columns = match ($data['action']) {
            'change-status' => $this->bulkParam($params, 'status', ['required', Rule::in(Employee::STATUSES)], fn ($v) => self::enumKey((string) $v)),
            'change-department' => $this->bulkParam($params, 'departmentId', ['present', 'nullable', 'uuid', $this->inTenant('departments')]),
            'set-manager' => $this->bulkParam($params, 'managerId', ['present', 'nullable', 'uuid', $this->inTenant('employees')]),
            'delete' => [],
        };

        $errors = [];
        $succeeded = 0;
        foreach ($data['ids'] as $id) {
            try {
                DB::transaction(function () use ($id, $data, $columns) {
                    $employee = Employee::find($id) ?? throw new NotFoundHttpException('Employee not found.');
                    if ($data['action'] === 'delete') {
                        $this->remove($employee);
                    } else {
                        if (array_key_exists('manager_id', $columns)) {
                            $this->assertValidManager($employee, $columns['manager_id']);
                        }
                        $this->applyChanges($employee, $columns);
                    }
                });
                $succeeded++;
                $this->audit->record('employee', 'employee.employee', $id, $data['action'] === 'delete' ? 'DELETE' : 'UPDATE', ['bulk' => $data['action']]);
            } catch (ValidationException $e) {
                $errors[] = ['id' => $id, 'message' => collect($e->errors())->flatten()->first()];
            } catch (Throwable $e) {
                $errors[] = ['id' => $id, 'message' => $e instanceof NotFoundHttpException ? 'Employee not found.' : 'Could not apply the change.'];
            }
        }

        return ApiResponse::ok([
            'action' => $data['action'],
            'total' => count($data['ids']),
            'succeeded' => $succeeded,
            'failed' => count($errors),
            'errors' => $errors,
        ], $errors ? 'Bulk action finished with errors' : 'Bulk action applied');
    }

    // ── Profile sub-resources ──────────────────────────────────────────────

    public function timeline(string $id): JsonResponse
    {
        $employee = Employee::findOrFail($id);

        return ApiResponse::ok($employee->timeline()->latest('date')->latest('created_at')->limit(100)->get()->map(fn (EmployeeTimelineEvent $e) => [
            'id' => $e->id,
            'action' => $e->action,
            'title' => $e->title,
            'detail' => $e->detail,
            'date' => self::date($e->date),
        ]));
    }

    public function feedback(string $id): JsonResponse
    {
        $employee = Employee::findOrFail($id);

        return ApiResponse::ok($employee->feedback()->latest()->limit(100)->get()->map(self::presentFeedback(...)));
    }

    public function addFeedback(Request $request, string $id): JsonResponse
    {
        $employee = Employee::findOrFail($id);
        $data = $request->validate([
            'type' => ['sometimes', 'string', Rule::in(array_merge(EmployeeFeedback::TYPES, array_map('strtolower', EmployeeFeedback::TYPES)))],
            'body' => ['required', 'string', 'min:2', 'max:5000'],
        ]);
        if ($employee->user_id !== null && $employee->user_id === $request->user()->id) {
            throw ValidationException::withMessages(['body' => 'You cannot give feedback to yourself.']);
        }

        $feedback = EmployeeFeedback::create([
            'employee_id' => $employee->id,
            'type' => strtoupper($data['type'] ?? 'PRAISE'),
            'body' => trim($data['body']),
            'author_id' => $request->user()->id,
            'author_name' => $request->user()->name,
        ]);
        $this->audit->record('employee', 'employee.feedback', $feedback->id, 'CREATE', ['employeeId' => $employee->id]);

        return ApiResponse::created(self::presentFeedback($feedback), 'Feedback added');
    }

    public function deleteFeedback(Request $request, string $id, string $feedbackId): JsonResponse
    {
        $employee = Employee::findOrFail($id);
        $feedback = $employee->feedback()->findOrFail($feedbackId);
        if ($feedback->author_id !== $request->user()->id) {
            throw new AccessDeniedHttpException('Only the author can delete this feedback.');
        }
        $feedback->delete();
        $this->audit->record('employee', 'employee.feedback', $feedback->id, 'DELETE', ['employeeId' => $employee->id]);

        return ApiResponse::ok(null, 'Feedback deleted');
    }

    public function reviews(string $id): JsonResponse
    {
        $employee = Employee::findOrFail($id);

        return ApiResponse::ok($employee->reviews()->latest()->get()->map(self::presentReview(...)));
    }

    /** A review also sets the employee's current rating and writes the timeline. */
    public function addReview(Request $request, string $id): JsonResponse
    {
        $employee = Employee::findOrFail($id);
        $data = $request->validate([
            'period' => ['required', 'string', 'max:40'],
            'rating' => ['required', 'numeric', 'min:1', 'max:5', 'multiple_of:0.5'],
            'goalsMet' => ['nullable', 'integer', 'min:0', 'max:100'],
            'summary' => ['nullable', 'string', 'max:5000'],
        ]);
        if ($employee->user_id !== null && $employee->user_id === $request->user()->id) {
            throw ValidationException::withMessages(['rating' => 'You cannot review yourself.']);
        }

        $review = DB::transaction(function () use ($employee, $data, $request) {
            $review = EmployeeReview::create([
                'employee_id' => $employee->id,
                'period' => trim($data['period']),
                'rating' => $data['rating'],
                'goals_met' => $data['goalsMet'] ?? null,
                'summary' => $data['summary'] ?? null,
                'reviewer_id' => $request->user()->id,
                'reviewer_name' => $request->user()->name,
            ]);
            $employee->forceFill(['rating' => $review->rating])->save();
            $this->event($employee, 'review', "Performance review: {$review->period}", 'Rated '.number_format($review->rating, 1).' / 5');

            return $review;
        });
        $this->audit->record('employee', 'employee.review', $review->id, 'CREATE', ['employeeId' => $employee->id]);

        return ApiResponse::created(self::presentReview($review), 'Review added');
    }

    /**
     * Projects the employee belongs to, from real project membership of the
     * linked login (the Node version kept a separate, hand-filled table).
     */
    public function projects(string $id): JsonResponse
    {
        $employee = Employee::findOrFail($id);
        if (! $this->allows('project.read')) {
            throw new AccessDeniedHttpException('Missing required permission: project.read');
        }
        if ($employee->user_id === null) {
            return ApiResponse::ok([], 'No linked user', ['linked' => false]);
        }

        $rows = Project::query()
            ->join('project_members', 'project_members.project_id', '=', 'projects.id')
            ->where('project_members.user_id', $employee->user_id)
            ->orderBy('projects.name')
            ->get(['projects.id', 'projects.name', 'projects.code', 'projects.status', 'projects.due_date', 'project_members.role'])
            ->map(fn ($p) => [
                'id' => $p->id,
                'name' => $p->name,
                'code' => $p->code,
                'status' => strtolower($p->status),
                'role' => strtolower($p->role),
                'dueDate' => self::date($p->due_date),
            ]);

        return ApiResponse::ok($rows, 'OK', ['linked' => true]);
    }

    // ── Internals ──────────────────────────────────────────────────────────

    /**
     * Save column changes and write a timeline entry for each change worth
     * remembering (title, department, status, manager).
     *
     * @param  array<string, mixed>  $columns
     */
    private function applyChanges(Employee $employee, array $columns): void
    {
        $before = [
            'title' => $employee->title,
            'department' => $employee->department?->name,
            'status' => $employee->status,
            'manager' => $employee->manager_name,
        ];
        $nameChanged = array_key_exists('name', $columns) && $columns['name'] !== $employee->name;

        $employee->fill($columns);
        $this->snapshotManager($employee);
        if (! $employee->isDirty()) {
            return;
        }
        $employee->save();
        $employee->load('department');

        if ($employee->wasChanged('title')) {
            $this->event($employee, 'role_change', 'Title changed to '.($employee->title ?? '—'), $before['title'] ? "Was {$before['title']}" : null);
        }
        if ($employee->wasChanged('department_id')) {
            $this->event($employee, 'department_change', 'Moved to '.($employee->department?->name ?? 'no department'), $before['department'] ? "From {$before['department']}" : null);
        }
        if ($employee->wasChanged('status')) {
            $this->event($employee, 'status_change', 'Status changed to '.self::label($employee->status), 'Was '.self::label($before['status']));
        }
        if ($employee->wasChanged('manager_id')) {
            $this->event($employee, 'manager_change', $employee->manager_name ? "Now reports to {$employee->manager_name}" : 'No longer has a manager', $before['manager'] ? "Previously {$before['manager']}" : null);
        }
        // Reports show their manager's name; keep the snapshot current.
        if ($nameChanged) {
            Employee::where('manager_id', $employee->id)->update(['manager_name' => $employee->name]);
        }
    }

    /** Soft-delete and release direct reports. Returns how many were released. */
    private function remove(Employee $employee): int
    {
        $reports = $employee->reports()->get();
        foreach ($reports as $report) {
            $report->forceFill(['manager_id' => null, 'manager_name' => null])->save();
            $this->event($report, 'manager_change', 'No longer has a manager', "{$employee->name} left the directory");
        }
        $employee->delete();

        return $reports->count();
    }

    private function snapshotManager(Employee $employee): void
    {
        if ($employee->isDirty('manager_id') || ! $employee->exists) {
            $employee->manager_name = $employee->manager_id ? Employee::whereKey($employee->manager_id)->value('name') : null;
        }
    }

    /** A manager must not be the employee or anyone who (indirectly) reports to them. */
    private function assertValidManager(Employee $employee, ?string $managerId): void
    {
        if ($managerId === null) {
            return;
        }
        $seen = [];
        $cursor = $managerId;
        while ($cursor !== null && ! isset($seen[$cursor])) {
            if ($cursor === $employee->id) {
                throw ValidationException::withMessages([
                    'managerId' => $managerId === $employee->id
                        ? 'An employee cannot be their own manager.'
                        : 'That would create a reporting loop.',
                ]);
            }
            $seen[$cursor] = true;
            $cursor = Employee::whereKey($cursor)->value('manager_id');
        }
    }

    /**
     * @param  list<array{name: string, level?: int}|string>  $skills
     */
    private function syncSkills(Employee $employee, array $skills): void
    {
        // A bare name (as the edit form sends) keeps the level the skill already had.
        $current = $employee->skills()->get()->mapWithKeys(fn (EmployeeSkill $s) => [mb_strtolower($s->name) => $s->level]);
        $levelFor = fn (string $name, ?int $level) => $level ?? $current[mb_strtolower(trim($name))] ?? 3;

        $wanted = collect($skills)
            ->map(fn ($s) => is_string($s) ? ['name' => $s, 'level' => null] : ['name' => $s['name'], 'level' => $s['level'] ?? null])
            ->map(fn ($s) => ['name' => trim($s['name']), 'level' => $levelFor($s['name'], $s['level'])])
            ->filter(fn ($s) => $s['name'] !== '')
            ->unique(fn ($s) => mb_strtolower($s['name']));

        $employee->skills()->delete();
        foreach ($wanted as $skill) {
            EmployeeSkill::create(['employee_id' => $employee->id] + $skill);
        }
    }

    private function event(Employee $employee, string $action, string $title, ?string $detail = null, ?\DateTimeInterface $date = null): void
    {
        EmployeeTimelineEvent::create([
            'employee_id' => $employee->id,
            'action' => $action,
            'title' => mb_substr($title, 0, 200),
            'detail' => $detail,
            'date' => $date ?? now(),
            'actor_id' => request()->user()?->id,
        ]);
    }

    /**
     * Validate one bulk parameter and return it as columns.
     *
     * @param  array<string, mixed>  $params
     * @param  list<mixed>  $rules
     * @return array<string, mixed>
     */
    private function bulkParam(array $params, string $key, array $rules, ?\Closure $cast = null): array
    {
        if ($cast !== null && isset($params[$key])) {
            $params[$key] = $cast($params[$key]);
        }
        $valid = validator($params, [$key => $rules], [], [$key => $key])->validate();

        return $this->toColumns([$key => $valid[$key]], self::FIELDS);
    }

    /** Accept "on leave" / "on-leave" / "On_Leave" for enum fields before validating. */
    private function normalize(Request $request): void
    {
        foreach (['status', 'employmentType'] as $key) {
            if (is_string($request->input($key))) {
                $request->merge([$key => self::enumKey($request->input($key))]);
            }
        }
    }

    /** @return array<string, mixed> */
    private function rules(?Employee $employee): array
    {
        $creating = $employee === null;
        $liveInTenant = fn (string $column) => Rule::unique('employees', $column)
            ->where('tenant_id', $this->tenantId())
            ->whereNull('deleted_at')
            ->ignore($employee?->id);

        return [
            'name' => $creating ? ['required_without_all:firstName,lastName', 'nullable', 'string', 'min:2', 'max:160'] : ['sometimes', 'string', 'min:2', 'max:160'],
            'firstName' => ['nullable', 'string', 'max:80'],
            'lastName' => ['nullable', 'string', 'max:80'],
            'email' => ['nullable', 'email', 'max:191', $liveInTenant('email')],
            'phone' => ['nullable', 'string', 'max:40'],
            'title' => ['nullable', 'string', 'max:120'],
            'departmentId' => ['nullable', 'uuid', $this->inTenant('departments')],
            'location' => ['nullable', 'string', 'max:120'],
            'employmentType' => ['nullable', 'string', Rule::in(Employee::EMPLOYMENT_TYPES)],
            'status' => ['nullable', 'string', Rule::in(Employee::STATUSES)],
            'managerId' => ['nullable', 'uuid', $this->inTenant('employees'), function (string $attr, mixed $value, \Closure $fail) use ($employee) {
                if ($employee !== null && $value !== null) {
                    try {
                        $this->assertValidManager($employee, $value);
                    } catch (ValidationException $e) {
                        $fail(collect($e->errors())->flatten()->first());
                    }
                }
            }],
            'userId' => ['nullable', 'uuid', $this->tenantMember(), $liveInTenant('user_id')],
            'allocationPct' => ['nullable', 'integer', 'min:0', 'max:100'],
            'billable' => ['nullable', 'boolean'],
            'joinedAt' => ['nullable', 'date'],
            'skills' => ['sometimes', 'array', 'max:30'],
            'skills.*' => [function (string $attr, mixed $value, \Closure $fail) {
                $name = is_string($value) ? $value : (is_array($value) ? ($value['name'] ?? null) : null);
                $level = is_array($value) ? ($value['level'] ?? 3) : 3;
                if (! is_string($name) || trim($name) === '' || mb_strlen($name) > 60) {
                    $fail('Each skill needs a name of at most 60 characters.');
                } elseif (! is_int($level) || $level < 1 || $level > 5) {
                    $fail('Skill level must be a whole number from 1 to 5.');
                }
            }],
        ];
    }

    private function load(string $id): Employee
    {
        return Employee::with(['department', 'skills', 'manager'])->findOrFail($id);
    }

    private static function enumKey(string $value): string
    {
        return strtoupper((string) preg_replace('/[\s-]+/', '_', trim($value)));
    }

    private static function label(?string $enum): string
    {
        return $enum ? ucfirst(strtolower(str_replace('_', ' ', $enum))) : '—';
    }

    /** @return array<string, mixed> */
    public static function present(Employee $e): array
    {
        return [
            'id' => $e->id,
            'userId' => $e->user_id,
            'firstName' => $e->first_name,
            'lastName' => $e->last_name,
            'name' => $e->name,
            'email' => $e->email,
            'phone' => $e->phone,
            'title' => $e->title,
            'departmentId' => $e->department_id,
            'departmentName' => $e->department?->name,
            'location' => $e->location,
            'employmentType' => strtolower($e->employment_type),
            'status' => strtolower($e->status),
            'managerId' => $e->manager_id,
            'managerName' => $e->manager_name,
            'allocationPct' => $e->allocation_pct,
            'availabilityPct' => max(0, 100 - $e->allocation_pct),
            'billable' => $e->billable,
            'rating' => $e->rating,
            'joinedAt' => self::date($e->joined_at),
            'skills' => $e->skills->map(fn (EmployeeSkill $s) => ['name' => $s->name, 'level' => $s->level])->values(),
            'createdAt' => $e->created_at?->toIso8601String(),
            'updatedAt' => $e->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function brief(Employee $e): array
    {
        return ['id' => $e->id, 'name' => $e->name, 'title' => $e->title, 'status' => strtolower($e->status)];
    }

    /** @return array<string, mixed> */
    private static function presentFeedback(EmployeeFeedback $f): array
    {
        return [
            'id' => $f->id,
            'type' => strtolower($f->type),
            'body' => $f->body,
            'authorId' => $f->author_id,
            'authorName' => $f->author_name,
            'createdAt' => $f->created_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentReview(EmployeeReview $r): array
    {
        return [
            'id' => $r->id,
            'period' => $r->period,
            'rating' => $r->rating,
            'goalsMet' => $r->goals_met,
            'summary' => $r->summary,
            'reviewerName' => $r->reviewer_name,
            'createdAt' => $r->created_at?->toIso8601String(),
        ];
    }
}
