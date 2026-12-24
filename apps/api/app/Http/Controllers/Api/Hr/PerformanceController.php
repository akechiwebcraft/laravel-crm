<?php

namespace App\Http\Controllers\Api\Hr;

use App\Http\Controllers\Api\ApiController;
use App\Models\Employee;
use App\Models\EmployeeReview;
use App\Models\EmployeeTimelineEvent;
use App\Models\Goal;
use App\Models\GoalCheckin;
use App\Models\ReviewCycle;
use App\Models\ReviewForm;
use App\Models\User;
use App\Support\ApiResponse;
use App\Support\Notifier;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Goals and review cycles, ported from services/performance-service.
 *
 * Who sees what (Node let any reader list every review form):
 * - goals: the owner, their manager (through the employee directory) and
 *   performance.manage holders;
 * - a review form: its reviewer while it is being written; HR at any time;
 *   the person reviewed only after the cycle closes, and peer reviewers stay
 *   anonymous to them.
 */
class PerformanceController extends ApiController
{
    // ── Goals ──────────────────────────────────────────────────────────────

    public function goals(Request $request): JsonResponse
    {
        $data = $request->validate(['userId' => ['nullable', 'uuid'], 'scope' => ['nullable', 'in:mine,team,all']]);
        $me = $request->user()->id;
        $query = Goal::query()->withCount('checkins');
        if (isset($data['userId'])) {
            $this->assertCanSeeUser($data['userId']);
            $query->where('user_id', $data['userId']);
        } elseif (($data['scope'] ?? 'mine') === 'team') {
            $query->whereIn('user_id', $this->reportUserIds($me));
        } elseif (($data['scope'] ?? 'mine') === 'all') {
            $this->assertManage();
        } else {
            $query->where('user_id', $me);
        }
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, Goal::STATUSES, true)) {
            $query->where('status', $status);
        }
        $goals = $query->orderByRaw("CASE status WHEN 'ACTIVE' THEN 0 WHEN 'DRAFT' THEN 1 WHEN 'COMPLETED' THEN 2 ELSE 3 END")
            ->orderBy('due_date')->orderBy('created_at')->limit(300)->get();

        return ApiResponse::ok($goals->map(self::presentGoal(...))->values());
    }

    public function showGoal(string $id): JsonResponse
    {
        $goal = $this->visibleGoal($id)->load('checkins', 'parent');

        return ApiResponse::ok(self::presentGoal($goal) + [
            'parentTitle' => $goal->parent?->title,
            'checkins' => $goal->checkins->map(fn (GoalCheckin $c) => [
                'id' => $c->id, 'progress' => $c->progress, 'note' => $c->note, 'authorName' => $c->author_name,
                'createdAt' => $c->created_at?->toIso8601String(),
            ])->values(),
        ]);
    }

    public function storeGoal(Request $request): JsonResponse
    {
        $data = $request->validate($this->goalRules(false) + ['userId' => ['nullable', 'uuid', $this->tenantMember()]]);
        $owner = $data['userId'] ?? $request->user()->id;
        if ($owner !== $request->user()->id) {
            $this->assertCanSeeUser($owner, write: true);
        }
        $this->assertParent($data['parentId'] ?? null, $owner);
        $goal = Goal::create($this->goalColumns($data) + [
            'user_id' => $owner,
            'owner_name' => User::find($owner)?->name,
            'created_by' => $request->user()->id,
        ]);
        if ($owner !== $request->user()->id) {
            Notifier::send($owner, 'performance', "New goal set for you: {$goal->title}", null, '/performance');
        }
        $this->audit->record('performance', 'performance.goal', $goal->id, 'CREATE', ['userId' => $owner]);

        return ApiResponse::created(self::presentGoal($goal->refresh()->loadCount('checkins')), 'Goal added');
    }

    public function updateGoal(Request $request, string $id): JsonResponse
    {
        $goal = $this->visibleGoal($id, write: true);
        $this->assertNotStale($goal, $request);
        $data = $request->validate($this->goalRules(true));
        if (array_key_exists('parentId', $data)) {
            $this->assertParent($data['parentId'], $goal->user_id, $goal->id);
        }
        $goal->update($this->goalColumns($data));
        $this->audit->record('performance', 'performance.goal', $goal->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentGoal($goal->loadCount('checkins')), 'Goal saved');
    }

    public function destroyGoal(string $id): JsonResponse
    {
        $goal = $this->visibleGoal($id, write: true);
        $goal->delete();
        $this->audit->record('performance', 'performance.goal', $goal->id, 'DELETE');

        return ApiResponse::ok(null, 'Goal deleted');
    }

    /** Progress moves only through check-ins, so there is always a trail. */
    public function checkin(Request $request, string $id): JsonResponse
    {
        $goal = $this->visibleGoal($id, write: true);
        $data = $request->validate(['progress' => ['required', 'integer', 'between:0,100'], 'note' => ['nullable', 'string', 'max:1000']]);
        if (in_array($goal->status, ['COMPLETED', 'CANCELLED'], true) && $data['progress'] < 100) {
            throw new ConflictHttpException('This goal is '.strtolower($goal->status).'. Reopen it before checking in.');
        }
        DB::transaction(function () use ($goal, $data, $request) {
            GoalCheckin::create([
                'goal_id' => $goal->id, 'author_id' => $request->user()->id, 'author_name' => $request->user()->name,
                'progress' => $data['progress'], 'note' => $data['note'] ?? null,
            ]);
            $goal->forceFill([
                'progress' => $data['progress'],
                'status' => $data['progress'] === 100 ? 'COMPLETED' : ($goal->status === 'DRAFT' ? 'ACTIVE' : $goal->status),
            ])->save();
        });
        $this->audit->record('performance', 'performance.goal', $goal->id, 'CHECKIN', ['progress' => $data['progress']]);

        return $this->showGoal($goal->id);
    }

    // ── Review cycles (HR) ─────────────────────────────────────────────────

    public function cycles(): JsonResponse
    {
        $cycles = ReviewCycle::query()
            ->withCount(['forms', 'forms as submitted_count' => fn (Builder $q) => $q->where('status', 'SUBMITTED')])
            ->latest('period_start')->get();

        return ApiResponse::ok($cycles->map(self::presentCycle(...))->values());
    }

    public function storeCycle(Request $request): JsonResponse
    {
        $cycle = ReviewCycle::create($this->cycleColumns($request->validate($this->cycleRules(false))));
        $this->audit->record('performance', 'performance.cycle', $cycle->id, 'CREATE');

        return ApiResponse::created(self::presentCycle($cycle->refresh()), 'Review cycle created');
    }

    public function updateCycle(Request $request, string $id): JsonResponse
    {
        $cycle = ReviewCycle::findOrFail($id);
        if ($cycle->status === 'CLOSED') {
            throw new ConflictHttpException('A closed cycle cannot be changed.');
        }
        $cycle->update($this->cycleColumns($request->validate($this->cycleRules(true))));
        $this->audit->record('performance', 'performance.cycle', $cycle->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentCycle($cycle), 'Review cycle saved');
    }

    /**
     * Open a cycle: a self review for everyone in the directory with a login,
     * and a manager review where their manager has one too.
     */
    public function openCycle(string $id): JsonResponse
    {
        $cycle = ReviewCycle::findOrFail($id);
        if ($cycle->status !== 'DRAFT') {
            throw new ConflictHttpException('Only a draft cycle can be opened.');
        }
        $employees = Employee::with('manager')->whereNotNull('user_id')->where('status', '!=', 'INACTIVE')->get();
        if ($employees->isEmpty()) {
            throw ValidationException::withMessages(['cycle' => 'Nobody in the employee directory is linked to a login, so there is no one to review.']);
        }
        $created = 0;
        DB::transaction(function () use ($cycle, $employees, &$created) {
            foreach ($employees as $e) {
                $created += $this->addForm($cycle, $e->user_id, $e->name, $e->user_id, $e->name, 'SELF') ? 1 : 0;
                if ($e->manager?->user_id && $e->manager->user_id !== $e->user_id) {
                    $created += $this->addForm($cycle, $e->user_id, $e->name, $e->manager->user_id, $e->manager->name, 'MANAGER') ? 1 : 0;
                }
            }
            $cycle->forceFill(['status' => 'OPEN', 'opened_at' => now()])->save();
        });
        foreach (ReviewForm::where('cycle_id', $cycle->id)->distinct()->pluck('reviewer_id') as $reviewer) {
            Notifier::send($reviewer, 'performance', "Reviews to write: {$cycle->name}", $cycle->self_due ? 'Self reviews due '.$cycle->self_due->format('M j') : null, '/performance/reviews');
        }
        $this->audit->record('performance', 'performance.cycle', $cycle->id, 'OPEN', ['forms' => $created]);

        return ApiResponse::ok(self::presentCycle($cycle->loadCount(['forms', 'forms as submitted_count' => fn (Builder $q) => $q->where('status', 'SUBMITTED')])), "{$cycle->name} is open: {$created} review form(s) sent out");
    }

    /** Close: results become visible to the people reviewed; manager ratings land on their HR profile. */
    public function closeCycle(string $id): JsonResponse
    {
        $cycle = ReviewCycle::findOrFail($id);
        if ($cycle->status !== 'OPEN') {
            throw new ConflictHttpException('Only an open cycle can be closed.');
        }
        $recorded = 0;
        DB::transaction(function () use ($cycle, &$recorded) {
            $managerForms = ReviewForm::where('cycle_id', $cycle->id)->where('type', 'MANAGER')->where('status', 'SUBMITTED')->get();
            foreach ($managerForms as $form) {
                $employee = Employee::where('user_id', $form->subject_id)->first();
                if (! $employee) {
                    continue;
                }
                EmployeeReview::create([
                    'employee_id' => $employee->id, 'period' => mb_substr($cycle->name, 0, 40), 'rating' => $form->rating,
                    'summary' => $form->summary, 'reviewer_id' => $form->reviewer_id, 'reviewer_name' => $form->reviewer_name,
                ]);
                $employee->forceFill(['rating' => $form->rating])->save();
                EmployeeTimelineEvent::create([
                    'employee_id' => $employee->id, 'action' => 'review', 'title' => "Performance review: {$cycle->name}",
                    'detail' => "Rated {$form->rating} / 5", 'date' => now(), 'actor_id' => request()->user()?->id,
                ]);
                $recorded++;
            }
            $cycle->forceFill(['status' => 'CLOSED', 'closed_at' => now()])->save();
        });
        foreach (ReviewForm::where('cycle_id', $cycle->id)->where('status', 'SUBMITTED')->where('type', '!=', 'SELF')->distinct()->pluck('subject_id') as $subject) {
            Notifier::send($subject, 'performance', "Your {$cycle->name} review results are ready", null, '/performance/reviews');
        }
        $this->audit->record('performance', 'performance.cycle', $cycle->id, 'CLOSE', ['ratingsRecorded' => $recorded]);

        return ApiResponse::ok(self::presentCycle($cycle->loadCount(['forms', 'forms as submitted_count' => fn (Builder $q) => $q->where('status', 'SUBMITTED')])), "Cycle closed; {$recorded} rating(s) recorded on profiles");
    }

    public function cycleForms(string $id): JsonResponse
    {
        $cycle = ReviewCycle::findOrFail($id);
        $forms = ReviewForm::where('cycle_id', $cycle->id)->orderBy('subject_name')->orderBy('type')->get();

        return ApiResponse::ok(['cycle' => self::presentCycle($cycle), 'forms' => $forms->map(fn (ReviewForm $f) => self::presentForm($f, true))->values()]);
    }

    public function addPeer(Request $request, string $id): JsonResponse
    {
        $cycle = ReviewCycle::findOrFail($id);
        if ($cycle->status !== 'OPEN') {
            throw new ConflictHttpException('Peers can be added only while the cycle is open.');
        }
        $data = $request->validate([
            'subjectId' => ['required', 'uuid', $this->tenantMember()],
            'reviewerId' => ['required', 'uuid', $this->tenantMember(), 'different:subjectId'],
        ], ['reviewerId.different' => 'A peer review must be written by someone else.']);
        $subject = User::findOrFail($data['subjectId']);
        $reviewer = User::findOrFail($data['reviewerId']);
        if (! $this->addForm($cycle, $subject->id, $subject->name, $reviewer->id, $reviewer->name, 'PEER')) {
            throw new ConflictHttpException("{$reviewer->name} is already reviewing {$subject->name} in this cycle.");
        }
        Notifier::send($reviewer->id, 'performance', "Peer review requested: {$subject->name}", $cycle->name, '/performance/reviews');
        $this->audit->record('performance', 'performance.review', null, 'ADD_PEER', ['cycleId' => $cycle->id]);

        return $this->cycleForms($cycle->id);
    }

    // ── Review forms ───────────────────────────────────────────────────────

    /** Forms I have to write (open cycles) and have written. */
    public function myForms(Request $request): JsonResponse
    {
        $forms = ReviewForm::with('cycle')->where('reviewer_id', $request->user()->id)
            ->whereHas('cycle', fn (Builder $q) => $q->whereIn('status', ['OPEN', 'CLOSED']))
            ->orderBy('status')->latest('created_at')->limit(200)->get();

        return ApiResponse::ok($forms->map(fn (ReviewForm $f) => self::presentForm($f, true))->values());
    }

    /** Reviews about me from closed cycles; peers are anonymous. */
    public function aboutMe(Request $request): JsonResponse
    {
        $me = $request->user()->id;
        $forms = ReviewForm::with('cycle')->where('subject_id', $me)->where('status', 'SUBMITTED')
            ->where(fn (Builder $q) => $q->where('type', 'SELF')->orWhereHas('cycle', fn (Builder $c) => $c->where('status', 'CLOSED')))
            ->latest('submitted_at')->limit(200)->get();

        return ApiResponse::ok($forms->map(fn (ReviewForm $f) => self::presentForm($f, $f->type !== 'PEER'))->values());
    }

    public function showForm(Request $request, string $id): JsonResponse
    {
        $form = ReviewForm::with('cycle')->findOrFail($id);
        $me = $request->user()->id;
        $isReviewer = $form->reviewer_id === $me;
        $isSubjectAllowed = $form->subject_id === $me && $form->status === 'SUBMITTED' && ($form->type === 'SELF' || $form->cycle->status === 'CLOSED');
        if (! $isReviewer && ! $isSubjectAllowed && ! $this->allows('performance.manage')) {
            throw new NotFoundHttpException('Review not found.');
        }

        return ApiResponse::ok(self::presentForm($form, $isReviewer || $form->type !== 'PEER' || $this->allows('performance.manage')));
    }

    public function saveForm(Request $request, string $id): JsonResponse
    {
        $form = $this->writableForm($request, $id);
        $data = $request->validate([
            'rating' => ['nullable', 'integer', 'between:1,5'],
            'strengths' => ['nullable', 'string', 'max:5000'],
            'improvements' => ['nullable', 'string', 'max:5000'],
            'summary' => ['nullable', 'string', 'max:5000'],
        ]);
        $form->forceFill($this->toColumns($data, ['rating' => 'rating', 'strengths' => 'strengths', 'improvements' => 'improvements', 'summary' => 'summary']))->save();

        return ApiResponse::ok(self::presentForm($form, true), 'Draft saved');
    }

    public function submitForm(Request $request, string $id): JsonResponse
    {
        $form = $this->writableForm($request, $id);
        $data = $request->validate([
            'rating' => ['required', 'integer', 'between:1,5'],
            'strengths' => ['nullable', 'string', 'max:5000'],
            'improvements' => ['nullable', 'string', 'max:5000'],
            'summary' => ['required', 'string', 'min:10', 'max:5000'],
        ], ['summary.min' => 'Write at least a sentence of summary.']);
        $form->forceFill($this->toColumns($data, ['rating' => 'rating', 'strengths' => 'strengths', 'improvements' => 'improvements', 'summary' => 'summary']) + [
            'status' => 'SUBMITTED', 'submitted_at' => now(),
        ])->save();
        $this->audit->record('performance', 'performance.review', $form->id, 'SUBMIT', ['type' => $form->type]);

        return ApiResponse::ok(self::presentForm($form, true), 'Review submitted');
    }

    // ── Internals ──────────────────────────────────────────────────────────

    private function writableForm(Request $request, string $id): ReviewForm
    {
        $form = ReviewForm::with('cycle')->where('reviewer_id', $request->user()->id)->findOr($id, fn () => throw new NotFoundHttpException('Review not found.'));
        if ($form->cycle->status !== 'OPEN') {
            throw new ConflictHttpException('This review cycle is closed.');
        }
        if ($form->status === 'SUBMITTED') {
            throw new ConflictHttpException('This review has already been submitted.');
        }

        return $form;
    }

    private function addForm(ReviewCycle $cycle, string $subjectId, ?string $subjectName, string $reviewerId, ?string $reviewerName, string $type): bool
    {
        $exists = ReviewForm::where('cycle_id', $cycle->id)->where('subject_id', $subjectId)->where('reviewer_id', $reviewerId)->where('type', $type)->exists();
        if ($exists) {
            return false;
        }
        ReviewForm::create([
            'cycle_id' => $cycle->id, 'subject_id' => $subjectId, 'subject_name' => $subjectName,
            'reviewer_id' => $reviewerId, 'reviewer_name' => $reviewerName, 'type' => $type,
        ]);

        return true;
    }

    /** User ids of the caller's direct reports, through the employee directory. */
    private function reportUserIds(string $userId): array
    {
        $me = Employee::where('user_id', $userId)->first();

        return $me ? Employee::where('manager_id', $me->id)->whereNotNull('user_id')->pluck('user_id')->all() : [];
    }

    private function assertManage(): void
    {
        if (! $this->allows('performance.manage')) {
            throw new AccessDeniedHttpException('Only HR can see everyone\'s goals.');
        }
    }

    private function assertCanSeeUser(string $userId, bool $write = false): void
    {
        $me = request()->user()->id;
        if ($userId === $me || $this->allows('performance.manage') || in_array($userId, $this->reportUserIds($me), true)) {
            return;
        }
        throw new AccessDeniedHttpException($write ? 'You can set goals only for yourself and your direct reports.' : "You can see only your own and your direct reports' goals.");
    }

    private function visibleGoal(string $id, bool $write = false): Goal
    {
        $goal = Goal::findOr($id, fn () => throw new NotFoundHttpException('Goal not found.'));
        try {
            $this->assertCanSeeUser($goal->user_id, $write);
        } catch (AccessDeniedHttpException) {
            throw new NotFoundHttpException('Goal not found.');
        }

        return $goal;
    }

    private function assertParent(?string $parentId, string $ownerId, ?string $selfId = null): void
    {
        if ($parentId === null) {
            return;
        }
        if ($parentId === $selfId) {
            throw ValidationException::withMessages(['parentId' => 'A goal cannot be its own parent.']);
        }
        $parent = Goal::find($parentId);
        if (! $parent) {
            throw ValidationException::withMessages(['parentId' => 'That parent goal does not exist.']);
        }
        // Walk up: a goal cannot sit under its own descendant.
        for ($p = $parent, $hops = 0; $p && $hops < 20; $p = $p->parent_id ? Goal::find($p->parent_id) : null, $hops++) {
            if ($selfId && $p->id === $selfId) {
                throw ValidationException::withMessages(['parentId' => 'That would make the goals a loop.']);
            }
        }
        if ($parent->user_id !== $ownerId) {
            $this->assertCanSeeUser($parent->user_id);
        }
    }

    /** @return array<string, mixed> */
    private function goalRules(bool $partial): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'title' => [$req, 'string', 'min:3', 'max:200'],
            'description' => ['nullable', 'string', 'max:5000'],
            'status' => ['sometimes', 'string'],
            'dueDate' => ['nullable', 'date_format:Y-m-d'],
            'weight' => ['sometimes', 'integer', 'between:1,10'],
            'parentId' => ['nullable', 'uuid'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function goalColumns(array $data): array
    {
        $columns = $this->toColumns($data, ['title' => 'title', 'description' => 'description', 'status' => 'status', 'dueDate' => 'due_date', 'weight' => 'weight', 'parentId' => 'parent_id']);
        if (isset($columns['status']) && ! in_array($columns['status'], Goal::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => 'Status must be draft, active, completed or cancelled.']);
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private function cycleRules(bool $partial): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'name' => [$req, 'string', 'max:120'],
            'periodStart' => [$req, 'date_format:Y-m-d'],
            'periodEnd' => [$req, 'date_format:Y-m-d', Rule::when(! $partial, 'after_or_equal:periodStart')],
            'selfDue' => ['nullable', 'date_format:Y-m-d'],
            'managerDue' => ['nullable', 'date_format:Y-m-d'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function cycleColumns(array $data): array
    {
        return $this->toColumns($data, ['name' => 'name', 'periodStart' => 'period_start', 'periodEnd' => 'period_end', 'selfDue' => 'self_due', 'managerDue' => 'manager_due']);
    }

    /** @return array<string, mixed> */
    private static function presentGoal(Goal $g): array
    {
        return [
            'id' => $g->id,
            'userId' => $g->user_id,
            'ownerName' => $g->owner_name,
            'parentId' => $g->parent_id,
            'title' => $g->title,
            'description' => $g->description,
            'status' => strtolower($g->status),
            'dueDate' => self::date($g->due_date),
            'progress' => $g->progress,
            'weight' => $g->weight,
            'checkinCount' => $g->checkins_count ?? null,
            'updatedAt' => $g->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentCycle(ReviewCycle $c): array
    {
        return [
            'id' => $c->id,
            'name' => $c->name,
            'periodStart' => self::date($c->period_start),
            'periodEnd' => self::date($c->period_end),
            'selfDue' => self::date($c->self_due),
            'managerDue' => self::date($c->manager_due),
            'status' => strtolower($c->status),
            'formCount' => $c->forms_count ?? null,
            'submittedCount' => $c->submitted_count ?? null,
            'openedAt' => $c->opened_at?->toIso8601String(),
            'closedAt' => $c->closed_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentForm(ReviewForm $f, bool $showReviewer): array
    {
        return [
            'id' => $f->id,
            'cycleId' => $f->cycle_id,
            'cycleName' => $f->cycle?->name,
            'cycleStatus' => $f->cycle ? strtolower($f->cycle->status) : null,
            'subjectId' => $f->subject_id,
            'subjectName' => $f->subject_name,
            'reviewerName' => $showReviewer ? $f->reviewer_name : null,
            'type' => strtolower($f->type),
            'status' => strtolower($f->status),
            'rating' => $f->rating,
            'strengths' => $f->strengths,
            'improvements' => $f->improvements,
            'summary' => $f->summary,
            'submittedAt' => $f->submitted_at?->toIso8601String(),
        ];
    }
}
