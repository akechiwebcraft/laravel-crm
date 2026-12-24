<?php

namespace App\Http\Controllers\Api\Hr;

use App\Http\Controllers\Api\ApiController;
use App\Models\Candidate;
use App\Models\Employee;
use App\Models\EmployeeTimelineEvent;
use App\Models\Interview;
use App\Models\Offer;
use App\Models\Requisition;
use App\Models\User;
use App\Support\ApiResponse;
use App\Support\Notifier;
use App\Support\Pagination;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Hiring, ported from services/recruitment-service.
 *
 * Recruiters (recruitment.manage) run openings, candidates and offers.
 * Interviewers need only recruitment.interview: they see the interviews
 * assigned to them (with the candidate's name and role, not the whole file)
 * and write their feedback.
 *
 * Accepting an offer moves the candidate to OFFER→HIRED only through "hire",
 * which also creates the employee record; an opening closes itself when its
 * headcount is filled.
 */
class RecruitmentController extends ApiController
{
    // ── Openings ───────────────────────────────────────────────────────────

    public function requisitions(Request $request): JsonResponse
    {
        $query = Requisition::with('department')->withCount([
            'candidates',
            'candidates as hired_count' => fn (Builder $q) => $q->where('stage', 'HIRED'),
            'candidates as active_count' => fn (Builder $q) => $q->whereNotIn('stage', ['HIRED', 'REJECTED', 'WITHDRAWN']),
        ]);
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, Requisition::STATUSES, true)) {
            $query->where('status', $status);
        }
        $this->applySearch($query, $request->query('search'), ['title', 'location']);
        Pagination::applySort($query, $request->query('sort') ?: '-createdAt', ['title' => 'title', 'createdAt' => 'created_at', 'status' => 'status', 'priority' => 'priority']);
        [$items, $meta] = Pagination::paginate($query, $request, self::presentRequisition(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function showRequisition(string $id): JsonResponse
    {
        $req = Requisition::with('department')->withCount(['candidates', 'candidates as hired_count' => fn (Builder $q) => $q->where('stage', 'HIRED'), 'candidates as active_count' => fn (Builder $q) => $q->whereNotIn('stage', ['HIRED', 'REJECTED', 'WITHDRAWN'])])->findOrFail($id);
        $pipeline = Candidate::where('requisition_id', $id)->selectRaw('stage, COUNT(*) as n')->groupBy('stage')->pluck('n', 'stage');

        return ApiResponse::ok(self::presentRequisition($req) + [
            'description' => $req->description,
            'pipeline' => collect(Candidate::STAGES)->mapWithKeys(fn ($s) => [strtolower($s) => (int) ($pipeline[$s] ?? 0)]),
        ]);
    }

    public function storeRequisition(Request $request): JsonResponse
    {
        $data = $request->validate($this->requisitionRules(false));
        $req = Requisition::create($this->requisitionColumns($data));
        $this->audit->record('recruitment', 'recruitment.requisition', $req->id, 'CREATE');

        return ApiResponse::created(self::presentRequisition($req->refresh()->load('department')), 'Opening created');
    }

    public function updateRequisition(Request $request, string $id): JsonResponse
    {
        $req = Requisition::findOrFail($id);
        $this->assertNotStale($req, $request);
        $data = $request->validate($this->requisitionRules(true));
        $columns = $this->requisitionColumns($data);
        $min = $columns['salary_min_cents'] ?? $req->salary_min_cents;
        $max = $columns['salary_max_cents'] ?? $req->salary_max_cents;
        if ($min !== null && $max !== null && $min > $max) {
            throw ValidationException::withMessages(['salaryMaxCents' => 'The maximum salary is below the minimum.']);
        }
        $req->fill($columns);
        if ($req->isDirty('status')) {
            $req->closed_at = in_array($req->status, ['CLOSED', 'CANCELLED'], true) ? now() : null;
        }
        $req->save();
        $this->audit->record('recruitment', 'recruitment.requisition', $req->id, 'UPDATE', $this->auditMeta($request));

        return $this->showRequisition($req->id);
    }

    // ── Candidates ─────────────────────────────────────────────────────────

    public function candidates(Request $request): JsonResponse
    {
        $query = Candidate::with('requisition');
        if ($req = $request->query('requisitionId')) {
            $query->where('requisition_id', $req);
        }
        $stage = strtoupper((string) $request->query('stage'));
        if (in_array($stage, Candidate::STAGES, true)) {
            $query->where('stage', $stage);
        } elseif ($request->query('stage') === 'active') {
            $query->whereNotIn('stage', ['HIRED', 'REJECTED', 'WITHDRAWN']);
        }
        $this->applySearch($query, $request->query('search'), ['first_name', 'last_name', 'email', 'current_company']);
        Pagination::applySort($query, $request->query('sort') ?: '-createdAt', ['name' => 'first_name', 'createdAt' => 'created_at', 'stage' => 'stage']);
        [$items, $meta] = Pagination::paginate($query, $request, self::presentCandidate(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function showCandidate(string $id): JsonResponse
    {
        $c = Candidate::with(['requisition', 'interviews', 'offers'])->findOrFail($id);

        return ApiResponse::ok(self::presentCandidate($c) + [
            'notes' => $c->notes,
            'linkedinUrl' => $c->linkedin_url,
            'interviews' => $c->interviews->map(self::presentInterview(...))->values(),
            'offers' => $c->offers->map(fn (Offer $o) => self::presentOffer($o, $c))->values(),
        ]);
    }

    public function storeCandidate(Request $request): JsonResponse
    {
        $data = $request->validate($this->candidateRules(null));
        $c = Candidate::create($this->candidateColumns($data));
        $this->audit->record('recruitment', 'recruitment.candidate', $c->id, 'CREATE');

        return ApiResponse::created(self::presentCandidate($c->refresh()->load('requisition')), 'Candidate added');
    }

    public function updateCandidate(Request $request, string $id): JsonResponse
    {
        $c = Candidate::findOrFail($id);
        $this->assertNotStale($c, $request);
        $data = $request->validate($this->candidateRules($c));
        $columns = $this->candidateColumns($data);
        if (isset($columns['stage']) && $columns['stage'] !== $c->stage) {
            if ($columns['stage'] === 'HIRED') {
                throw ValidationException::withMessages(['stage' => 'Use "Hire" on an accepted offer to mark someone hired.']);
            }
            if ($c->stage === 'HIRED') {
                throw new ConflictHttpException('This candidate has been hired; their stage can no longer change.');
            }
        }
        $c->update($columns);
        $this->audit->record('recruitment', 'recruitment.candidate', $c->id, 'UPDATE', $this->auditMeta($request));

        return $this->showCandidate($c->id);
    }

    public function destroyCandidate(string $id): JsonResponse
    {
        $c = Candidate::findOrFail($id);
        if ($c->stage === 'HIRED') {
            throw new ConflictHttpException('A hired candidate is kept for the record.');
        }
        $c->delete();
        $this->audit->record('recruitment', 'recruitment.candidate', $c->id, 'DELETE');

        return ApiResponse::ok(null, 'Candidate removed');
    }

    // ── Interviews ─────────────────────────────────────────────────────────

    public function scheduleInterview(Request $request, string $id): JsonResponse
    {
        $c = Candidate::findOrFail($id);
        if (in_array($c->stage, ['HIRED', 'REJECTED', 'WITHDRAWN'], true)) {
            throw new ConflictHttpException('This candidate is no longer in the process.');
        }
        $data = $request->validate([
            'interviewerId' => ['required', 'uuid', $this->tenantMember()],
            'scheduledAt' => ['required', 'date', 'after:now'],
            'durationMins' => ['sometimes', 'integer', 'between:15,480'],
            'type' => ['sometimes', Rule::in(array_merge(Interview::TYPES, array_map('strtolower', Interview::TYPES)))],
            'location' => ['nullable', 'string', 'max:200'],
        ], ['scheduledAt.after' => 'Pick a time in the future.']);
        $interviewer = User::findOrFail($data['interviewerId']);
        $interview = DB::transaction(function () use ($c, $data, $interviewer) {
            $i = Interview::create([
                'candidate_id' => $c->id, 'interviewer_id' => $interviewer->id, 'interviewer_name' => $interviewer->name,
                'scheduled_at' => $data['scheduledAt'], 'duration_mins' => $data['durationMins'] ?? 60,
                'type' => strtoupper($data['type'] ?? 'PANEL'), 'location' => $data['location'] ?? null,
            ]);
            if (in_array($c->stage, ['NEW', 'SCREENING'], true)) {
                $c->forceFill(['stage' => 'INTERVIEW'])->save();
            }

            return $i;
        });
        Notifier::send($interviewer->id, 'recruitment', "Interview: {$c->fullName()}", $interview->scheduled_at->toDayDateTimeString().' UTC', '/recruitment/interviews');
        $this->audit->record('recruitment', 'recruitment.interview', $interview->id, 'CREATE', ['candidateId' => $c->id]);

        return ApiResponse::created(self::presentInterview($interview), 'Interview scheduled');
    }

    /** Interviews assigned to me (any interviewer), upcoming first. */
    public function myInterviews(Request $request): JsonResponse
    {
        $items = Interview::with('candidate.requisition')->where('interviewer_id', $request->user()->id)
            ->orderByRaw("CASE status WHEN 'SCHEDULED' THEN 0 ELSE 1 END")->orderBy('scheduled_at')->limit(200)->get();

        return ApiResponse::ok($items->map(fn (Interview $i) => self::presentInterview($i) + [
            'candidateName' => $i->candidate?->fullName(),
            'candidateTitle' => $i->candidate?->current_title,
            'requisitionTitle' => $i->candidate?->requisition?->title,
        ])->values());
    }

    /** The interviewer records the outcome; recruiters may cancel or mark a no-show. */
    public function updateInterview(Request $request, string $interviewId): JsonResponse
    {
        $interview = Interview::findOrFail($interviewId);
        $isInterviewer = $interview->interviewer_id === $request->user()->id;
        $isRecruiter = $this->allows('recruitment.manage');
        if (! $isInterviewer && ! $isRecruiter) {
            throw new NotFoundHttpException('Interview not found.');
        }
        $data = $request->validate([
            'status' => ['required', Rule::in(['completed', 'cancelled', 'no_show', 'COMPLETED', 'CANCELLED', 'NO_SHOW'])],
            'rating' => ['required_if:status,completed,COMPLETED', 'nullable', 'integer', 'between:1,5'],
            'recommendation' => ['required_if:status,completed,COMPLETED', 'nullable', Rule::in(['hire', 'no_hire', 'unsure', 'HIRE', 'NO_HIRE', 'UNSURE'])],
            'feedback' => ['required_if:status,completed,COMPLETED', 'nullable', 'string', 'min:10', 'max:5000'],
        ], ['feedback.required_if' => 'Write your feedback.', 'rating.required_if' => 'Give a rating.', 'recommendation.required_if' => 'Say whether you would hire.']);
        $status = strtoupper($data['status']);
        if ($status === 'COMPLETED' && ! $isInterviewer) {
            throw ValidationException::withMessages(['status' => 'Only the interviewer can record the outcome.']);
        }
        if ($interview->status === 'COMPLETED') {
            throw new ConflictHttpException('Feedback for this interview is already in.');
        }
        $interview->forceFill([
            'status' => $status,
            'rating' => $status === 'COMPLETED' ? $data['rating'] : null,
            'recommendation' => $status === 'COMPLETED' ? strtoupper($data['recommendation']) : null,
            'feedback' => $status === 'COMPLETED' ? $data['feedback'] : null,
        ])->save();
        $this->audit->record('recruitment', 'recruitment.interview', $interview->id, $status);

        return ApiResponse::ok(self::presentInterview($interview), 'Interview updated');
    }

    // ── Offers ─────────────────────────────────────────────────────────────

    public function createOffer(Request $request, string $id): JsonResponse
    {
        $c = Candidate::with('requisition')->findOrFail($id);
        if (in_array($c->stage, ['HIRED', 'REJECTED', 'WITHDRAWN'], true)) {
            throw new ConflictHttpException('This candidate is no longer in the process.');
        }
        if (Offer::where('candidate_id', $c->id)->whereIn('status', ['DRAFT', 'EXTENDED', 'ACCEPTED'])->exists()) {
            throw new ConflictHttpException('This candidate already has a live offer. Revoke it first.');
        }
        $data = $request->validate([
            'baseSalaryCents' => ['required', 'integer', 'min:1', 'max:100000000000'],
            'currency' => ['nullable', 'string', 'size:3'],
            'startDate' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:today'],
            'expiresOn' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:today'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $offer = DB::transaction(function () use ($c, $data) {
            $offer = Offer::create([
                'candidate_id' => $c->id, 'base_salary_cents' => $data['baseSalaryCents'],
                'currency' => strtoupper($data['currency'] ?? $c->requisition?->currency ?? 'USD'),
                'start_date' => $data['startDate'] ?? null, 'expires_on' => $data['expiresOn'] ?? null, 'notes' => $data['notes'] ?? null,
            ]);
            $c->forceFill(['stage' => 'OFFER'])->save();

            return $offer;
        });
        $this->audit->record('recruitment', 'recruitment.offer', $offer->id, 'CREATE', ['candidateId' => $c->id]);

        return ApiResponse::created(self::presentOffer($offer, $c), 'Offer drafted');
    }

    /** extend | accept | decline | revoke */
    public function offerAction(Request $request, string $offerId, string $action): JsonResponse
    {
        $allowed = ['extend' => ['DRAFT'], 'accept' => ['EXTENDED'], 'decline' => ['EXTENDED'], 'revoke' => ['DRAFT', 'EXTENDED']];
        if (! isset($allowed[$action])) {
            throw new NotFoundHttpException('Unknown action.');
        }
        $offer = DB::transaction(function () use ($offerId, $action, $allowed) {
            $offer = Offer::lockForUpdate()->findOrFail($offerId);
            if (! in_array($offer->status, $allowed[$action], true)) {
                throw new ConflictHttpException('An offer that is '.strtolower($offer->status)." cannot be {$action}ed.");
            }
            $status = ['extend' => 'EXTENDED', 'accept' => 'ACCEPTED', 'decline' => 'DECLINED', 'revoke' => 'REVOKED'][$action];
            $offer->forceFill(['status' => $status] + ($action === 'extend' ? ['extended_at' => now()] : ['decided_at' => now()]))->save();
            if (in_array($status, ['DECLINED', 'REVOKED'], true)) {
                // Back to interviewing; the recruiter decides what happens next.
                Candidate::whereKey($offer->candidate_id)->where('stage', 'OFFER')->update(['stage' => 'INTERVIEW']);
            }

            return $offer;
        });
        $this->audit->record('recruitment', 'recruitment.offer', $offer->id, strtoupper($action));

        return ApiResponse::ok(self::presentOffer($offer, Candidate::find($offer->candidate_id)), 'Offer '.strtolower($offer->status));
    }

    /** Accepted offer → employee record; closes the opening once its headcount is filled. */
    public function hire(Request $request, string $id): JsonResponse
    {
        $c = Candidate::with('requisition')->findOrFail($id);
        $offer = Offer::where('candidate_id', $c->id)->where('status', 'ACCEPTED')->latest('decided_at')->first();
        if (! $offer) {
            throw new ConflictHttpException('Hire someone once they have accepted an offer.');
        }
        if ($c->stage === 'HIRED') {
            throw new ConflictHttpException('Already hired.');
        }
        if (Employee::where('email', $c->email)->exists()) {
            throw new ConflictHttpException("An employee with {$c->email} already exists.");
        }
        $employee = DB::transaction(function () use ($c, $offer, $request) {
            $employee = Employee::create([
                'first_name' => $c->first_name, 'last_name' => $c->last_name, 'email' => $c->email, 'phone' => $c->phone,
                'title' => $c->requisition?->title, 'department_id' => $c->requisition?->department_id, 'location' => $c->requisition?->location,
                'joined_at' => $offer->start_date?->toDateString() ?? now()->toDateString(), 'created_by' => $request->user()->id,
            ]);
            EmployeeTimelineEvent::create([
                'employee_id' => $employee->id, 'action' => 'joined', 'title' => 'Hired'.($c->requisition ? " for {$c->requisition->title}" : ''),
                'detail' => 'From recruitment', 'date' => $employee->joined_at, 'actor_id' => $request->user()->id,
            ]);
            $c->forceFill(['stage' => 'HIRED', 'employee_id' => $employee->id])->save();
            if ($req = $c->requisition) {
                $hired = Candidate::where('requisition_id', $req->id)->where('stage', 'HIRED')->count();
                if ($hired >= $req->headcount && $req->status === 'OPEN') {
                    $req->forceFill(['status' => 'CLOSED', 'closed_at' => now()])->save();
                }
            }

            return $employee;
        });
        $this->audit->record('recruitment', 'recruitment.candidate', $c->id, 'HIRE', ['employeeId' => $employee->id]);

        return ApiResponse::ok(['candidateId' => $c->id, 'employeeId' => $employee->id], "{$c->fullName()} hired; employee record created");
    }

    // ── Internals ──────────────────────────────────────────────────────────

    /** @return array<string, mixed> */
    private function requisitionRules(bool $partial): array
    {
        $req = $partial ? 'sometimes' : 'required';

        return [
            'title' => [$req, 'string', 'max:160'],
            'departmentId' => ['nullable', 'uuid', $this->inTenant('departments')],
            'location' => ['nullable', 'string', 'max:120'],
            'headcount' => ['sometimes', 'integer', 'between:1,500'],
            'status' => ['sometimes', 'string'],
            'priority' => ['sometimes', 'string'],
            'description' => ['nullable', 'string', 'max:10000'],
            'salaryMinCents' => ['nullable', 'integer', 'min:0', 'max:100000000000'],
            'salaryMaxCents' => ['nullable', 'integer', 'min:0', 'max:100000000000', Rule::when(! $partial && request()->filled('salaryMinCents'), 'gte:salaryMinCents')],
            'currency' => ['nullable', 'string', 'size:3'],
            'hiringManagerId' => ['nullable', 'uuid', $this->tenantMember()],
        ];
    }

    /** @param array<string, mixed> $data */
    private function requisitionColumns(array $data): array
    {
        $columns = $this->toColumns($data, [
            'title' => 'title', 'departmentId' => 'department_id', 'location' => 'location', 'headcount' => 'headcount',
            'status' => 'status', 'priority' => 'priority', 'description' => 'description',
            'salaryMinCents' => 'salary_min_cents', 'salaryMaxCents' => 'salary_max_cents', 'currency' => 'currency',
        ]);
        if (isset($columns['priority'])) {
            $columns['priority'] = strtoupper($columns['priority']);
        }
        if (isset($columns['status']) && ! in_array($columns['status'], Requisition::STATUSES, true)) {
            throw ValidationException::withMessages(['status' => 'Unknown status.']);
        }
        if (isset($columns['priority']) && ! in_array($columns['priority'], Requisition::PRIORITIES, true)) {
            throw ValidationException::withMessages(['priority' => 'Priority must be low, medium, high or urgent.']);
        }
        if (array_key_exists('hiringManagerId', $data)) {
            $columns['hiring_manager_id'] = $data['hiringManagerId'];
            $columns['hiring_manager_name'] = $data['hiringManagerId'] ? User::find($data['hiringManagerId'])?->name : null;
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private function candidateRules(?Candidate $c): array
    {
        $req = $c ? 'sometimes' : 'required';
        $requisition = request()->input('requisitionId', $c?->requisition_id);

        return [
            'requisitionId' => ['nullable', 'uuid', $this->inTenant('requisitions')],
            'firstName' => [$req, 'string', 'max:80'],
            'lastName' => ['nullable', 'string', 'max:80'],
            'email' => [$req, 'email', 'max:191',
                Rule::unique('candidates', 'email')->where('tenant_id', $this->tenantId())->where('requisition_id', $requisition)->ignore($c?->id)],
            'phone' => ['nullable', 'string', 'max:40'],
            'linkedinUrl' => ['nullable', 'url:https,http', 'max:300'],
            'currentCompany' => ['nullable', 'string', 'max:160'],
            'currentTitle' => ['nullable', 'string', 'max:160'],
            'stage' => ['sometimes', 'string'],
            'source' => ['nullable', 'string', 'max:60'],
            'notes' => ['nullable', 'string', 'max:10000'],
        ];
    }

    /** @param array<string, mixed> $data */
    private function candidateColumns(array $data): array
    {
        $columns = $this->toColumns($data, [
            'requisitionId' => 'requisition_id', 'firstName' => 'first_name', 'lastName' => 'last_name', 'email' => 'email',
            'phone' => 'phone', 'linkedinUrl' => 'linkedin_url', 'currentCompany' => 'current_company', 'currentTitle' => 'current_title',
            'stage' => 'stage', 'source' => 'source', 'notes' => 'notes',
        ]);
        if (isset($columns['stage'])) {
            $columns['stage'] = strtoupper($columns['stage']);
            if (! in_array($columns['stage'], Candidate::STAGES, true)) {
                throw ValidationException::withMessages(['stage' => 'Unknown stage.']);
            }
        }
        if (isset($columns['email'])) {
            $columns['email'] = mb_strtolower(trim($columns['email']));
        }

        return $columns;
    }

    /** @return array<string, mixed> */
    private static function presentRequisition(Requisition $r): array
    {
        return [
            'id' => $r->id,
            'title' => $r->title,
            'departmentId' => $r->department_id,
            'departmentName' => $r->department?->name,
            'location' => $r->location,
            'headcount' => $r->headcount,
            'hiredCount' => $r->hired_count ?? null,
            'candidateCount' => $r->candidates_count ?? null,
            'activeCount' => $r->active_count ?? null,
            'status' => strtolower($r->status),
            'priority' => strtolower($r->priority),
            'salaryMinCents' => $r->salary_min_cents,
            'salaryMaxCents' => $r->salary_max_cents,
            'currency' => $r->currency,
            'hiringManagerId' => $r->hiring_manager_id,
            'hiringManagerName' => $r->hiring_manager_name,
            'createdAt' => $r->created_at?->toIso8601String(),
            'updatedAt' => $r->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentCandidate(Candidate $c): array
    {
        return [
            'id' => $c->id,
            'name' => $c->fullName(),
            'firstName' => $c->first_name,
            'lastName' => $c->last_name,
            'email' => $c->email,
            'phone' => $c->phone,
            'currentCompany' => $c->current_company,
            'currentTitle' => $c->current_title,
            'stage' => strtolower($c->stage),
            'source' => $c->source,
            'requisitionId' => $c->requisition_id,
            'requisitionTitle' => $c->requisition?->title,
            'employeeId' => $c->employee_id,
            'createdAt' => $c->created_at?->toIso8601String(),
            'updatedAt' => $c->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentInterview(Interview $i): array
    {
        return [
            'id' => $i->id,
            'candidateId' => $i->candidate_id,
            'interviewerId' => $i->interviewer_id,
            'interviewerName' => $i->interviewer_name,
            'scheduledAt' => $i->scheduled_at?->toIso8601String(),
            'durationMins' => $i->duration_mins,
            'type' => strtolower($i->type),
            'location' => $i->location,
            'status' => strtolower($i->status),
            'rating' => $i->rating,
            'recommendation' => $i->recommendation ? strtolower($i->recommendation) : null,
            'feedback' => $i->feedback,
        ];
    }

    /** @return array<string, mixed> */
    private static function presentOffer(Offer $o, ?Candidate $c): array
    {
        return [
            'id' => $o->id,
            'candidateId' => $o->candidate_id,
            'candidateName' => $c?->fullName(),
            'status' => strtolower($o->status),
            'baseSalaryCents' => $o->base_salary_cents,
            'currency' => $o->currency,
            'startDate' => self::date($o->start_date),
            'expiresOn' => self::date($o->expires_on),
            'notes' => $o->notes,
            'extendedAt' => $o->extended_at?->toIso8601String(),
            'decidedAt' => $o->decided_at?->toIso8601String(),
        ];
    }
}
