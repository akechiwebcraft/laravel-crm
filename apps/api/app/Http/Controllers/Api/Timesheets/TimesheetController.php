<?php

namespace App\Http\Controllers\Api\Timesheets;

use App\Http\Controllers\Api\ApiController;
use App\Models\Project;
use App\Models\Task;
use App\Models\Timesheet;
use App\Models\TimesheetActivity;
use App\Models\TimesheetEntry;
use App\Models\User;
use App\Support\ApiResponse;
use App\Support\Pagination;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Weekly timesheets, ported from services/timesheet-service.
 *
 * Visibility: everyone sees their own timesheets; only holders of
 * `timesheet.approve` see other people's (the Node version let any
 * `timesheet.read` holder list everyone's). Nobody approves their own.
 */
class TimesheetController extends ApiController
{
    private const MINUTES_PER_DAY = 24 * 60;

    // ── Reads ──────────────────────────────────────────────────────────────

    /** The week containing `date` for a user (default: me). Not created until time is logged. */
    public function week(Request $request): JsonResponse
    {
        $data = $request->validate(['date' => ['nullable', 'date'], 'userId' => ['nullable', 'uuid']]);
        $userId = $this->subjectUser($data['userId'] ?? null);
        [$start, $end] = self::weekOf($data['date'] ?? null);

        $timesheet = Timesheet::with(['entries', 'activity' => fn ($q) => $q->latest('created_at')->latest('id')])
            ->where('user_id', $userId)
            ->whereDate('period_start', $start)
            ->first();

        return ApiResponse::ok($timesheet ? self::presentFull($timesheet) : [
            'id' => null,
            'userId' => $userId,
            'periodStart' => $start->toDateString(),
            'periodEnd' => $end->toDateString(),
            'status' => 'draft',
            'totalMinutes' => 0,
            'billableMinutes' => 0,
            'targetMinutes' => 2400,
            'entries' => [],
            'activity' => [],
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'userId' => ['nullable', 'uuid'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
        ]);
        $query = $this->visible(Timesheet::query());
        if ($userId = $data['userId'] ?? null) {
            $query->where('user_id', $this->subjectUser($userId));
        }
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, Timesheet::STATUSES, true)) {
            $query->where('status', $status);
        }
        if ($from = $data['from'] ?? null) {
            $query->whereDate('period_end', '>=', $from);
        }
        if ($to = $data['to'] ?? null) {
            $query->whereDate('period_start', '<=', $to);
        }
        Pagination::applySort($query, $request->query('sort') ?: '-periodStart', [
            'periodStart' => 'period_start', 'status' => 'status', 'totalMinutes' => 'total_minutes', 'ownerName' => 'owner_name',
        ]);

        [$items, $meta] = Pagination::paginate($query, $request, self::present(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** Submitted timesheets awaiting a decision, oldest first, never the caller's own. */
    /** GET /timesheets/entries: the caller's own entries between two dates, optionally only on timesheets in one status. */
    public function entries(Request $request): JsonResponse
    {
        $data = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'status' => ['nullable', 'string'],
        ]);
        $query = TimesheetEntry::where('user_id', $request->user()->id);
        if ($from = $data['from'] ?? null) {
            $query->whereDate('date', '>=', $from);
        }
        if ($to = $data['to'] ?? null) {
            $query->whereDate('date', '<=', $to);
        }
        $status = strtoupper((string) ($data['status'] ?? ''));
        if (in_array($status, Timesheet::STATUSES, true)) {
            $query->whereHas('timesheet', fn (Builder $q) => $q->where('status', $status));
        }

        return ApiResponse::ok($query->orderBy('date')->orderBy('created_at')->limit(1000)->get()->map(self::presentEntry(...))->values());
    }

    public function pending(Request $request): JsonResponse
    {
        $items = Timesheet::query()
            ->where('status', 'SUBMITTED')
            ->where('user_id', '!=', $request->user()->id)
            ->orderBy('submitted_at')
            ->limit(200)
            ->get()
            ->map(self::present(...));

        return ApiResponse::ok($items);
    }

    /** My logged time in a range, by project, with billable split. */
    public function summary(Request $request): JsonResponse
    {
        $data = $request->validate(['from' => ['required', 'date'], 'to' => ['required', 'date', 'after_or_equal:from']]);
        $rows = TimesheetEntry::query()
            ->where('user_id', $request->user()->id)
            ->whereDate('date', '>=', $data['from'])
            ->whereDate('date', '<=', $data['to'])
            ->selectRaw('project_id, project_name, SUM(minutes) as minutes, SUM(CASE WHEN billable THEN minutes ELSE 0 END) as billable_minutes')
            ->groupBy('project_id', 'project_name')
            ->orderByDesc('minutes')
            ->get();

        return ApiResponse::ok([
            'totalMinutes' => (int) $rows->sum('minutes'),
            'billableMinutes' => (int) $rows->sum('billable_minutes'),
            'byProject' => $rows->map(fn ($r) => [
                'projectId' => $r->project_id,
                'projectName' => $r->project_name ?? 'No project',
                'minutes' => (int) $r->minutes,
                'billableMinutes' => (int) $r->billable_minutes,
            ]),
        ]);
    }

    public function show(string $id): JsonResponse
    {
        return ApiResponse::ok(self::presentFull($this->findVisible($id)->load(['entries', 'activity' => fn ($q) => $q->latest('created_at')->latest('id')])));
    }

    // ── Entries (always the caller's own) ─────────────────────────────────

    public function addEntry(Request $request): JsonResponse
    {
        $data = $request->validate($this->entryRules(partial: false));
        $user = $request->user();

        $entry = DB::transaction(function () use ($data, $user) {
            $timesheet = $this->editableWeek($user, $data['date']);
            $this->assertDayCapacity($user->id, $data['date'], $data['minutes']);
            $entry = new TimesheetEntry([
                'timesheet_id' => $timesheet->id,
                'user_id' => $user->id,
                'date' => $data['date'],
                'minutes' => $data['minutes'],
                'billable' => $data['billable'] ?? true,
                'note' => $data['note'] ?? null,
            ]);
            $this->applyLinks($entry, $data['taskId'] ?? null, $data['projectId'] ?? null);
            $entry->save();
            $timesheet->recompute();

            return $entry;
        });
        $this->audit->record('timesheet', 'timesheet.entry', $entry->id, 'CREATE', ['minutes' => $entry->minutes]);

        return ApiResponse::created(self::presentEntry($entry), 'Time logged');
    }

    /**
     * PUT /timesheets/week: save a whole week at once, the way the original
     * CRM's week editor does. The week's entries are replaced by the ones
     * sent (rows of 0 hours are dropped); `status: submitted` also submits it.
     * An approved week stays locked.
     */
    public function saveWeek(Request $request): JsonResponse
    {
        $data = $request->validate([
            'periodStart' => ['required', 'date_format:Y-m-d'],
            'periodEnd' => ['required', 'date_format:Y-m-d', 'after_or_equal:periodStart'],
            'projectId' => ['nullable', 'uuid', $this->inTenant('projects')],
            'status' => ['nullable', 'string'],
            'entries' => ['present', 'array', 'max:500'],
            'entries.*.date' => ['required', 'date_format:Y-m-d', 'after_or_equal:periodStart', 'before_or_equal:periodEnd'],
            'entries.*.hours' => ['required', 'numeric', 'min:0', 'max:24'],
            'entries.*.projectId' => ['nullable', 'uuid', $this->inTenant('projects')],
            'entries.*.taskId' => ['nullable', 'uuid', $this->inTenant('tasks')],
            'entries.*.taskName' => ['nullable', 'string', 'max:255'],
            'entries.*.billable' => ['nullable', 'boolean'],
            'entries.*.note' => ['nullable', 'string', 'max:500'],
        ]);
        $user = $request->user();
        $submitting = strtolower((string) ($data['status'] ?? 'draft')) === 'submitted';
        $rows = array_values(array_filter(
            array_map(fn (array $e) => $e + ['minutes' => (int) round(((float) $e['hours']) * 60)], $data['entries']),
            fn (array $e) => $e['minutes'] > 0,
        ));
        $perDay = [];
        foreach ($rows as $e) {
            $perDay[$e['date']] = ($perDay[$e['date']] ?? 0) + $e['minutes'];
            if ($perDay[$e['date']] > self::MINUTES_PER_DAY) {
                throw ValidationException::withMessages(['entries' => 'That would put more than 24 hours on '.CarbonImmutable::parse($e['date'])->format('M j').'.']);
            }
        }
        if ($submitting && $rows === []) {
            throw ValidationException::withMessages(['entries' => 'Log some time before submitting.']);
        }

        $timesheet = DB::transaction(function () use ($data, $user, $rows, $submitting) {
            $timesheet = Timesheet::where('user_id', $user->id)->whereDate('period_start', $data['periodStart'])->lockForUpdate()->first();
            if ($timesheet === null) {
                $timesheet = Timesheet::create([
                    'user_id' => $user->id,
                    'owner_name' => $user->name,
                    'period_start' => $data['periodStart'],
                    'period_end' => $data['periodEnd'],
                ]);
                $this->log($timesheet, 'created', null);
            } elseif ($timesheet->status === 'APPROVED') {
                throw new ConflictHttpException('The week of '.$timesheet->period_start->format('M j').' is approved and locked.');
            }

            TimesheetEntry::where('timesheet_id', $timesheet->id)->delete();
            foreach ($rows as $e) {
                $entry = new TimesheetEntry([
                    'timesheet_id' => $timesheet->id,
                    'user_id' => $user->id,
                    'date' => $e['date'],
                    'minutes' => $e['minutes'],
                    'billable' => $e['billable'] ?? true,
                    'note' => $e['note'] ?? null,
                ]);
                $this->applyLinks($entry, $e['taskId'] ?? null, $e['projectId'] ?? ($data['projectId'] ?? null));
                if ($entry->task_id === null && ! empty($e['taskName'])) {
                    $entry->task_title = $e['taskName'];
                }
                $entry->save();
            }
            $timesheet->forceFill(['period_end' => $data['periodEnd'], 'owner_name' => $user->name])->save();
            $timesheet->recompute();

            $status = $submitting ? 'SUBMITTED' : 'DRAFT';
            if ($timesheet->status !== $status || $submitting) {
                $timesheet->forceFill([
                    'status' => $status,
                    'submitted_at' => $submitting ? now() : null,
                    'decided_at' => null, 'decided_by' => null, 'decided_by_name' => null, 'decision_note' => null,
                ])->save();
                $this->log($timesheet, $submitting ? 'submitted' : 'saved', null);
            }

            return $timesheet;
        });
        $this->audit->record('timesheet', 'timesheet.timesheet', $timesheet->id, $submitting ? 'SUBMITTED' : 'UPDATE', ['entries' => count($rows)]);

        return ApiResponse::ok(self::present($timesheet->refresh()), 'Timesheet saved');
    }

    public function updateEntry(Request $request, string $entryId): JsonResponse
    {
        $entry = $this->ownEntry($request, $entryId);
        $data = $request->validate($this->entryRules(partial: true));

        DB::transaction(function () use ($entry, $data, $request) {
            $from = $entry->timesheet;
            $this->assertEditable($from);
            $date = $data['date'] ?? $entry->date->toDateString();
            $minutes = $data['minutes'] ?? $entry->minutes;
            $this->assertDayCapacity($entry->user_id, $date, $minutes, $entry->id);

            // A new date may fall in another week: the entry moves there.
            $to = $this->editableWeek($request->user(), $date);
            $entry->fill(array_intersect_key($data, array_flip(['minutes', 'billable', 'note'])));
            $entry->date = $date;
            $entry->timesheet_id = $to->id;
            if (array_key_exists('taskId', $data) || array_key_exists('projectId', $data)) {
                // An untouched field keeps its value; a newly picked task brings its own project.
                $taskId = array_key_exists('taskId', $data) ? $data['taskId'] : $entry->task_id;
                $projectId = array_key_exists('projectId', $data)
                    ? $data['projectId']
                    : ($taskId !== null && $taskId !== $entry->task_id ? null : $entry->project_id);
                $this->applyLinks($entry, $taskId, $projectId);
            }
            $entry->save();
            $from->recompute();
            if ($to->id !== $from->id) {
                $to->recompute();
            }
        });
        $this->audit->record('timesheet', 'timesheet.entry', $entry->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentEntry($entry->refresh()), 'Entry updated');
    }

    public function deleteEntry(Request $request, string $entryId): JsonResponse
    {
        $entry = $this->ownEntry($request, $entryId);
        $timesheet = $entry->timesheet;
        $this->assertEditable($timesheet);
        DB::transaction(function () use ($entry, $timesheet) {
            $entry->delete();
            $timesheet->recompute();
        });
        $this->audit->record('timesheet', 'timesheet.entry', $entry->id, 'DELETE');

        return ApiResponse::ok(null, 'Entry deleted');
    }

    // ── Workflow ───────────────────────────────────────────────────────────

    public function submit(Request $request, string $id): JsonResponse
    {
        $timesheet = $this->findOwn($request, $id);
        if (! $timesheet->isEditable()) {
            throw new ConflictHttpException('Only a draft or rejected timesheet can be submitted.');
        }
        if ($timesheet->total_minutes === 0) {
            throw ValidationException::withMessages(['entries' => 'Log some time before submitting.']);
        }

        return $this->transition($timesheet, 'SUBMITTED', 'submitted', null, ['submitted_at' => now(), 'decided_at' => null, 'decided_by' => null, 'decided_by_name' => null, 'decision_note' => null]);
    }

    /** The owner takes a submitted timesheet back to edit it. */
    public function recall(Request $request, string $id): JsonResponse
    {
        $timesheet = $this->findOwn($request, $id);
        if ($timesheet->status !== 'SUBMITTED') {
            throw new ConflictHttpException('Only a submitted timesheet can be recalled.');
        }

        return $this->transition($timesheet, 'DRAFT', 'recalled', null, ['submitted_at' => null]);
    }

    public function approve(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['note' => ['nullable', 'string', 'max:1000']]);

        return $this->decide($request, $id, 'APPROVED', $data['note'] ?? null);
    }

    public function reject(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['note' => ['required', 'string', 'min:3', 'max:1000']]);

        return $this->decide($request, $id, 'REJECTED', $data['note']);
    }

    public function comment(Request $request, string $id): JsonResponse
    {
        $timesheet = $this->findVisible($id);
        $data = $request->validate(['body' => ['required', 'string', 'min:1', 'max:2000']]);
        $this->log($timesheet, 'comment', trim($data['body']));

        return ApiResponse::created(self::presentFull($timesheet->load(['entries', 'activity' => fn ($q) => $q->latest('created_at')->latest('id')])), 'Comment added');
    }

    // ── Internals ──────────────────────────────────────────────────────────

    private function decide(Request $request, string $id, string $status, ?string $note): JsonResponse
    {
        $timesheet = Timesheet::findOrFail($id);
        if ($timesheet->user_id === $request->user()->id) {
            throw new AccessDeniedHttpException('You cannot approve or reject your own timesheet.');
        }
        if ($timesheet->status !== 'SUBMITTED') {
            throw new ConflictHttpException('Only a submitted timesheet can be approved or rejected.');
        }

        return $this->transition($timesheet, $status, strtolower($status), $note, [
            'decided_at' => now(),
            'decided_by' => $request->user()->id,
            'decided_by_name' => $request->user()->name,
            'decision_note' => $note,
        ]);
    }

    /** @param array<string, mixed> $extra */
    private function transition(Timesheet $timesheet, string $status, string $action, ?string $note, array $extra): JsonResponse
    {
        DB::transaction(function () use ($timesheet, $status, $action, $note, $extra) {
            $timesheet->forceFill(['status' => $status] + $extra)->save();
            $this->log($timesheet, $action, $note);
        });
        $this->audit->record('timesheet', 'timesheet.timesheet', $timesheet->id, strtoupper($action));

        return ApiResponse::ok(self::presentFull($timesheet->load(['entries', 'activity' => fn ($q) => $q->latest('created_at')->latest('id')])), 'Timesheet '.$action);
    }

    private function log(Timesheet $timesheet, string $action, ?string $note): void
    {
        TimesheetActivity::create([
            'timesheet_id' => $timesheet->id,
            'action' => $action,
            'actor_id' => request()->user()?->id,
            'actor_name' => request()->user()?->name,
            'note' => $note,
        ]);
    }

    /** Find or create the caller's timesheet for the week of $date; it must be editable. */
    private function editableWeek(User $user, string $date): Timesheet
    {
        [$start, $end] = self::weekOf($date);
        $find = fn () => Timesheet::where('user_id', $user->id)->whereDate('period_start', $start)->first();

        $timesheet = $find();
        if ($timesheet === null) {
            try {
                $timesheet = DB::transaction(function () use ($user, $start, $end) {
                    $t = Timesheet::create([
                        'user_id' => $user->id,
                        'owner_name' => $user->name,
                        'period_start' => $start->toDateString(),
                        'period_end' => $end->toDateString(),
                    ]);
                    $this->log($t, 'created', null);

                    return $t;
                });
            } catch (UniqueConstraintViolationException) {
                $timesheet = $find(); // created concurrently
            }
        }
        $this->assertEditable($timesheet);

        return $timesheet;
    }

    private function assertEditable(Timesheet $timesheet): void
    {
        if (! $timesheet->isEditable()) {
            $week = $timesheet->period_start->format('M j');
            throw new ConflictHttpException($timesheet->status === 'SUBMITTED'
                ? "The week of {$week} is submitted. Recall it to make changes."
                : "The week of {$week} is approved and locked.");
        }
    }

    private function assertDayCapacity(string $userId, string $date, int $minutes, ?string $ignoreEntryId = null): void
    {
        $logged = (int) TimesheetEntry::where('user_id', $userId)
            ->whereDate('date', $date)
            ->when($ignoreEntryId, fn ($q) => $q->whereKeyNot($ignoreEntryId))
            ->sum('minutes');
        if ($logged + $minutes > self::MINUTES_PER_DAY) {
            throw ValidationException::withMessages(['minutes' => 'That would put more than 24 hours on '.CarbonImmutable::parse($date)->format('M j').'.']);
        }
    }

    /** Snapshot task/project names; a task's project wins unless one is given. */
    private function applyLinks(TimesheetEntry $entry, ?string $taskId, ?string $projectId): void
    {
        $task = $taskId ? Task::findOrFail($taskId) : null;
        $projectId ??= $task?->project_id;
        $project = $projectId ? Project::findOrFail($projectId) : null;

        $entry->task_id = $task?->id;
        $entry->task_key = $task ? 'TASK-'.$task->number : null;
        $entry->task_title = $task?->title;
        $entry->project_id = $project?->id;
        $entry->project_name = $project?->name;
    }

    /** @return array<string, mixed> */
    private function entryRules(bool $partial): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'date' => [$req, 'date_format:Y-m-d', 'before_or_equal:today'],
            'minutes' => [$req, 'integer', 'min:1', 'max:'.self::MINUTES_PER_DAY],
            'taskId' => ['nullable', 'uuid', $this->inTenant('tasks')],
            'projectId' => ['nullable', 'uuid', $this->inTenant('projects')],
            'billable' => ['sometimes', 'boolean'],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }

    /** The user whose timesheets are requested: anyone else needs timesheet.approve. */
    private function subjectUser(?string $userId): string
    {
        $me = request()->user()->id;
        if ($userId === null || $userId === $me) {
            return $me;
        }
        if (! $this->allows('timesheet.approve')) {
            throw new AccessDeniedHttpException("Only approvers can view other people's timesheets.");
        }

        return $userId;
    }

    private function visible(Builder $query): Builder
    {
        return $this->allows('timesheet.approve') ? $query : $query->where('user_id', request()->user()->id);
    }

    /** Someone else's timesheet is a 404, not a 403, for non-approvers: its existence is not theirs to know. */
    private function findVisible(string $id): Timesheet
    {
        return $this->visible(Timesheet::query())->findOrFail($id);
    }

    private function findOwn(Request $request, string $id): Timesheet
    {
        $timesheet = $this->findVisible($id);
        if ($timesheet->user_id !== $request->user()->id) {
            throw new AccessDeniedHttpException('Only the owner can do this.');
        }

        return $timesheet;
    }

    private function ownEntry(Request $request, string $entryId): TimesheetEntry
    {
        return TimesheetEntry::where('user_id', $request->user()->id)->findOr($entryId, fn () => throw new NotFoundHttpException('Entry not found.'));
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} Monday..Sunday */
    private static function weekOf(?string $date): array
    {
        $start = CarbonImmutable::parse($date ?? 'today')->startOfWeek(CarbonImmutable::MONDAY)->startOfDay();

        return [$start, $start->addDays(6)];
    }

    /** @return array<string, mixed> */
    public static function present(Timesheet $t): array
    {
        return [
            'id' => $t->id,
            'userId' => $t->user_id,
            'ownerName' => $t->owner_name,
            'periodStart' => self::date($t->period_start),
            'periodEnd' => self::date($t->period_end),
            'status' => strtolower($t->status),
            'totalMinutes' => $t->total_minutes,
            'billableMinutes' => $t->billable_minutes,
            'targetMinutes' => $t->target_minutes,
            'submittedAt' => $t->submitted_at?->toIso8601String(),
            'decidedAt' => $t->decided_at?->toIso8601String(),
            'decidedByName' => $t->decided_by_name,
            'decisionNote' => $t->decision_note,
            'updatedAt' => $t->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentFull(Timesheet $t): array
    {
        return self::present($t) + [
            'entries' => $t->entries->map(self::presentEntry(...))->values(),
            'activity' => $t->activity->map(fn (TimesheetActivity $a) => [
                'id' => $a->id,
                'action' => $a->action,
                'actorName' => $a->actor_name,
                'note' => $a->note,
                'createdAt' => $a->created_at?->toIso8601String(),
            ])->values(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentEntry(TimesheetEntry $e): array
    {
        return [
            'id' => $e->id,
            'timesheetId' => $e->timesheet_id,
            'date' => self::date($e->date),
            'minutes' => $e->minutes,
            'billable' => $e->billable,
            'note' => $e->note,
            'projectId' => $e->project_id,
            'projectName' => $e->project_name,
            'taskId' => $e->task_id,
            'taskKey' => $e->task_key,
            'taskTitle' => $e->task_title,
        ];
    }
}
