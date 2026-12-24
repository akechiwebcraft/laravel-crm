<?php

namespace App\Http\Controllers\Api\Leave;

use App\Http\Controllers\Api\ApiController;
use App\Models\Holiday;
use App\Models\LeaveBalance;
use App\Models\LeaveRequest;
use App\Models\LeaveType;
use App\Models\User;
use App\Support\ApiResponse;
use App\Support\LeaveDays;
use App\Support\Pagination;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Leave, ported from services/leave-service.
 *
 * Differences from Node, each a fix:
 * - the server counts the days (weekdays minus holidays); Node stored the
 *   client's `days` as given;
 * - overlapping requests are refused;
 * - nobody approves their own leave, and only the owner cancels;
 * - approved leave can be cancelled only before it starts (Node also returned
 *   days already taken);
 * - a request may not span two years, because balances are per year.
 */
class LeaveController extends ApiController
{
    private const HALF = 'regex:/^\d{1,3}(\.[05])?$/';

    // ── Leave types ────────────────────────────────────────────────────────

    public function types(Request $request): JsonResponse
    {
        $query = LeaveType::query()->orderBy('name');
        if (! $request->boolean('includeInactive')) {
            $query->where('is_active', true);
        }

        return ApiResponse::ok($query->get()->map(self::presentType(...))->values());
    }

    public function storeType(Request $request): JsonResponse
    {
        $type = LeaveType::create($this->typeColumns($request->validate($this->typeRules(null))));
        $this->audit->record('leave', 'leave.type', $type->id, 'CREATE', ['code' => $type->code]);

        return ApiResponse::created(self::presentType($type->refresh()), 'Leave type added');
    }

    public function updateType(Request $request, string $id): JsonResponse
    {
        $type = LeaveType::findOrFail($id);
        $type->update($this->typeColumns($request->validate($this->typeRules($type))));
        $this->audit->record('leave', 'leave.type', $type->id, 'UPDATE', $this->auditMeta($request));

        return ApiResponse::ok(self::presentType($type), 'Leave type updated');
    }

    /** A type that was ever used is kept for history: deactivate it instead. */
    public function destroyType(string $id): JsonResponse
    {
        $type = LeaveType::findOrFail($id);
        if (LeaveRequest::where('leave_type_id', $type->id)->exists()) {
            throw new ConflictHttpException("{$type->name} has leave requests. Deactivate it instead.");
        }
        $type->delete();
        $this->audit->record('leave', 'leave.type', $type->id, 'DELETE');

        return ApiResponse::ok(null, 'Leave type deleted');
    }

    // ── Holidays ───────────────────────────────────────────────────────────

    public function holidays(Request $request): JsonResponse
    {
        $year = (int) ($request->validate(['year' => ['nullable', 'integer', 'between:2000,2100']])['year'] ?? now()->year);
        $items = Holiday::whereYear('date', $year)->orderBy('date')->get();

        return ApiResponse::ok($items->map(fn (Holiday $h) => [
            'id' => $h->id, 'name' => $h->name, 'date' => self::date($h->date), 'isOptional' => $h->is_optional,
        ])->values());
    }

    public function storeHoliday(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'date' => ['required', 'date_format:Y-m-d'],
            'isOptional' => ['sometimes', 'boolean'],
        ]);
        // Eloquent stores dates as "Y-m-d 00:00:00", so a plain unique rule would miss it.
        if ($existing = Holiday::whereDate('date', $data['date'])->first()) {
            throw ValidationException::withMessages(['date' => "{$existing->name} is already on that date."]);
        }
        $holiday = Holiday::create(['name' => trim($data['name']), 'date' => $data['date'], 'is_optional' => $data['isOptional'] ?? false]);
        $this->audit->record('leave', 'leave.holiday', $holiday->id, 'CREATE', ['date' => $data['date']]);

        return ApiResponse::created(['id' => $holiday->id, 'name' => $holiday->name, 'date' => $data['date'], 'isOptional' => $holiday->is_optional], 'Holiday added');
    }

    public function destroyHoliday(string $id): JsonResponse
    {
        $holiday = Holiday::findOrFail($id);
        $holiday->delete();
        $this->audit->record('leave', 'leave.holiday', $holiday->id, 'DELETE');

        return ApiResponse::ok(null, 'Holiday removed');
    }

    // ── Balances ───────────────────────────────────────────────────────────

    /** One row per active type for a person and year; tracked types without an allocation show as such. */
    public function balances(Request $request): JsonResponse
    {
        $data = $request->validate(['userId' => ['nullable', 'uuid'], 'year' => ['nullable', 'integer', 'between:2000,2100']]);
        $userId = $this->subjectUser($data['userId'] ?? null);
        $year = (int) ($data['year'] ?? now()->year);
        $rows = LeaveBalance::where('user_id', $userId)->where('year', $year)->get()->keyBy('leave_type_id');

        $items = LeaveType::where('is_active', true)->orderBy('name')->get()
            ->map(fn (LeaveType $t) => self::presentBalance($t, $rows->get($t->id), $year))
            ->values();

        return ApiResponse::ok($items);
    }

    /** Everyone's balances for one year (managers). */
    public function allBalances(Request $request): JsonResponse
    {
        $year = (int) ($request->validate(['year' => ['nullable', 'integer', 'between:2000,2100']])['year'] ?? now()->year);
        $rows = LeaveBalance::with(['leaveType', 'user:id,name'])->where('year', $year)->get();

        return ApiResponse::ok($rows->sortBy(fn (LeaveBalance $b) => [$b->user?->name, $b->leaveType->name])->map(fn (LeaveBalance $b) => [
            'userId' => $b->user_id,
            'userName' => $b->user?->name,
        ] + self::presentBalance($b->leaveType, $b, $year))->values());
    }

    /** Grant or re-grant an entitlement. Re-granting keeps used and pending. */
    public function setBalance(Request $request): JsonResponse
    {
        $data = $request->validate([
            'userId' => ['required', 'uuid', $this->tenantMember()],
            'leaveTypeId' => ['required', 'uuid', $this->inTenant('leave_types')],
            'year' => ['required', 'integer', 'between:2000,2100'],
            'allocated' => ['required', self::HALF],
            'carryForward' => ['sometimes', self::HALF],
        ], ['allocated.regex' => 'Use whole or half days, e.g. 12 or 1.5.', 'carryForward.regex' => 'Use whole or half days, e.g. 12 or 1.5.']);

        $balance = DB::transaction(function () use ($data) {
            $balance = LeaveBalance::where('user_id', $data['userId'])->where('leave_type_id', $data['leaveTypeId'])
                ->where('year', $data['year'])->lockForUpdate()->first()
                ?? new LeaveBalance(['user_id' => $data['userId'], 'leave_type_id' => $data['leaveTypeId'], 'year' => $data['year']]);
            $balance->allocated_halves = LeaveDays::toHalves($data['allocated']);
            if (array_key_exists('carryForward', $data)) {
                $balance->carry_forward_halves = LeaveDays::toHalves($data['carryForward']);
            }
            $balance->save();

            return $balance;
        });
        $this->audit->record('leave', 'leave.balance', $balance->id, 'UPDATE', ['allocatedHalves' => $balance->allocated_halves]);

        return ApiResponse::ok(self::presentBalance($balance->leaveType, $balance, $balance->year), 'Balance saved');
    }

    /** One-off correction (+/- days) with a reason, e.g. comp-off. */
    public function adjustBalance(Request $request, string $id): JsonResponse
    {
        $data = $request->validate([
            'days' => ['required', 'regex:/^-?\d{1,3}(\.[05])?$/', 'not_in:0,-0,0.0,-0.0'],
            'reason' => ['required', 'string', 'min:3', 'max:300'],
        ], ['days.regex' => 'Use whole or half days, e.g. 1 or -0.5.']);
        $balance = DB::transaction(function () use ($id, $data) {
            $balance = LeaveBalance::lockForUpdate()->findOrFail($id);
            $next = $balance->adjustment_halves + LeaveDays::toHalves($data['days']);
            if (abs($next) > 32000) {
                throw ValidationException::withMessages(['days' => 'That adjustment is too large.']);
            }
            $balance->adjustment_halves = $next;
            $balance->save();

            return $balance;
        });
        $this->audit->record('leave', 'leave.balance', $balance->id, 'ADJUST', ['halves' => LeaveDays::toHalves($data['days']), 'reason' => $data['reason']]);

        return ApiResponse::ok(self::presentBalance($balance->leaveType, $balance, $balance->year), 'Balance adjusted');
    }

    /** Give every active member each tracked type's yearly allowance, where they have none yet for that year. */
    public function allocateYear(Request $request): JsonResponse
    {
        $year = (int) $request->validate(['year' => ['required', 'integer', 'between:2000,2100']])['year'];
        $types = LeaveType::where('is_active', true)->where('tracks_balance', true)->where('yearly_allowance_halves', '>', 0)->get();
        $members = $this->memberIds();
        $created = 0;

        DB::transaction(function () use ($types, $members, $year, &$created) {
            foreach ($types as $type) {
                $have = LeaveBalance::where('leave_type_id', $type->id)->where('year', $year)->pluck('user_id')->all();
                foreach (array_diff($members, $have) as $userId) {
                    LeaveBalance::create(['user_id' => $userId, 'leave_type_id' => $type->id, 'year' => $year, 'allocated_halves' => $type->yearly_allowance_halves]);
                    $created++;
                }
            }
        });
        $this->audit->record('leave', 'leave.balance', null, 'ALLOCATE', ['year' => $year, 'created' => $created]);

        return ApiResponse::ok(['created' => $created], $created === 0 ? 'Everyone already has an allocation' : "{$created} allocation(s) created");
    }

    // ── Requests ───────────────────────────────────────────────────────────

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'userId' => ['nullable', 'uuid'],
            'leaveTypeId' => ['nullable', 'uuid'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'scope' => ['nullable', 'in:mine,all'],
        ]);
        $query = LeaveRequest::with('leaveType');
        if (isset($data['userId'])) {
            $query->where('user_id', $this->subjectUser($data['userId']));
        } elseif (($data['scope'] ?? 'mine') === 'all') {
            $this->subjectUser(null, all: true); // permission check; no filter
        } else {
            $query->where('user_id', $request->user()->id);
        }
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, LeaveRequest::STATUSES, true)) {
            $query->where('status', $status);
        }
        if ($type = $data['leaveTypeId'] ?? null) {
            $query->where('leave_type_id', $type);
        }
        if ($from = $data['from'] ?? null) {
            $query->whereDate('end_date', '>=', $from);
        }
        if ($to = $data['to'] ?? null) {
            $query->whereDate('start_date', '<=', $to);
        }
        $this->applySearch($query, $request->query('search'), ['owner_name', 'reason']);
        Pagination::applySort($query, $request->query('sort') ?: '-startDate', [
            'startDate' => 'start_date', 'status' => 'status', 'ownerName' => 'owner_name', 'createdAt' => 'created_at',
        ]);
        [$items, $meta] = Pagination::paginate($query, $request, self::presentRequest(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    /** Pending requests from other people, oldest first. */
    public function pending(Request $request): JsonResponse
    {
        $items = LeaveRequest::with('leaveType')->where('status', 'PENDING')
            ->where('user_id', '!=', $request->user()->id)
            ->orderBy('created_at')->limit(200)->get();

        return ApiResponse::ok($items->map(fn (LeaveRequest $r) => self::presentRequest($r) + [
            'availableAfter' => $this->availableAfterApproval($r),
        ])->values());
    }

    /** Who is out between two dates (approved leave only; no type or reason: that is private). */
    public function calendar(Request $request): JsonResponse
    {
        $data = $request->validate(['from' => ['required', 'date_format:Y-m-d'], 'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from']]);
        if (CarbonImmutable::parse($data['from'])->diffInDays(CarbonImmutable::parse($data['to'])) > 93) {
            throw ValidationException::withMessages(['to' => 'Ask for at most three months at a time.']);
        }
        $items = LeaveRequest::where('status', 'APPROVED')
            ->whereDate('end_date', '>=', $data['from'])->whereDate('start_date', '<=', $data['to'])
            ->orderBy('start_date')->get();
        $holidays = Holiday::whereDate('date', '>=', $data['from'])->whereDate('date', '<=', $data['to'])->orderBy('date')->get();

        return ApiResponse::ok([
            'absences' => $items->map(fn (LeaveRequest $r) => [
                'id' => $r->id, 'userId' => $r->user_id, 'ownerName' => $r->owner_name,
                'startDate' => self::date($r->start_date), 'endDate' => self::date($r->end_date), 'halfDay' => $r->half_day,
            ])->values(),
            'holidays' => $holidays->map(fn (Holiday $h) => ['date' => self::date($h->date), 'name' => $h->name, 'isOptional' => $h->is_optional])->values(),
        ]);
    }

    /** How many days a request would take and what would be left, without saving it. */
    public function quote(Request $request): JsonResponse
    {
        $data = $request->validate($this->requestRules());
        [$type, $start, $end, $halves] = $this->measure($data);
        $balance = $this->balanceFor($request->user()->id, $type, $start->year);

        return ApiResponse::ok([
            'days' => LeaveDays::toDays($halves),
            'tracked' => $type->tracks_balance,
            'available' => $balance ? LeaveDays::toDays($balance->availableHalves()) : null,
            'availableAfter' => $balance ? LeaveDays::toDays($balance->availableHalves() - $halves) : null,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate($this->requestRules() + ['reason' => ['nullable', 'string', 'max:1000']]);
        $user = $request->user();
        [$type, $start, $end, $halves] = $this->measure($data);

        $leave = DB::transaction(function () use ($data, $user, $type, $start, $end, $halves) {
            $overlap = LeaveRequest::where('user_id', $user->id)->whereIn('status', ['PENDING', 'APPROVED'])
                ->whereDate('start_date', '<=', $end->toDateString())->whereDate('end_date', '>=', $start->toDateString())
                ->lockForUpdate()->first();
            if ($overlap) {
                throw ValidationException::withMessages(['startDate' => 'You already have leave from '.$overlap->start_date->format('M j').' to '.$overlap->end_date->format('M j').'.']);
            }
            $autoApprove = ! $type->requires_approval;
            if ($type->tracks_balance) {
                $balance = $this->balanceFor($user->id, $type, $start->year, lock: true);
                if ($balance === null) {
                    throw ValidationException::withMessages(['leaveTypeId' => "You have no {$type->name} allocated for {$start->year}. Ask HR to set your balance."]);
                }
                if ($balance->availableHalves() + $type->negative_cap_halves < $halves) {
                    throw ValidationException::withMessages(['endDate' => 'Not enough '.$type->name.': '.LeaveDays::toDays($balance->availableHalves()).' day(s) left, this needs '.LeaveDays::toDays($halves).'.']);
                }
                $balance->increment($autoApprove ? 'used_halves' : 'pending_halves', $halves);
            }

            $leave = new LeaveRequest([
                'user_id' => $user->id,
                'owner_name' => $user->name,
                'leave_type_id' => $type->id,
                'start_date' => $start->toDateString(),
                'end_date' => $end->toDateString(),
                'half_day' => (bool) ($data['halfDay'] ?? false),
                'days_halves' => $halves,
                'reason' => isset($data['reason']) ? trim($data['reason']) : null,
            ]);
            if ($autoApprove) {
                $leave->forceFill(['status' => 'APPROVED', 'decided_at' => now(), 'decision_note' => 'Approved automatically: this leave type needs no approval.']);
            }
            $leave->save();

            return $leave;
        });
        $this->audit->record('leave', 'leave.request', $leave->id, 'CREATE', ['halves' => $halves, 'status' => $leave->status]);

        return ApiResponse::created(self::presentRequest($leave->load('leaveType')), $leave->status === 'APPROVED' ? 'Leave booked' : 'Leave requested');
    }

    public function approve(Request $request, string $id): JsonResponse
    {
        $note = $request->validate(['note' => ['nullable', 'string', 'max:1000']])['note'] ?? null;

        return $this->decide($request, $id, 'APPROVED', $note);
    }

    public function reject(Request $request, string $id): JsonResponse
    {
        $note = $request->validate(['note' => ['required', 'string', 'min:3', 'max:1000']])['note'];

        return $this->decide($request, $id, 'REJECTED', $note);
    }

    /** The owner withdraws a pending request, or approved leave that has not started. */
    public function cancel(Request $request, string $id): JsonResponse
    {
        $leave = DB::transaction(function () use ($request, $id) {
            $leave = LeaveRequest::with('leaveType')->lockForUpdate()->findOrFail($id);
            if ($leave->user_id !== $request->user()->id) {
                throw new AccessDeniedHttpException('Only the person on leave can cancel it.');
            }
            if ($leave->status === 'APPROVED' && $leave->start_date->toDateString() <= now()->toDateString()) {
                throw new ConflictHttpException('This leave has already started. Ask HR to adjust your balance instead.');
            }
            if (! in_array($leave->status, ['PENDING', 'APPROVED'], true)) {
                throw new ConflictHttpException('Only pending or upcoming approved leave can be cancelled.');
            }
            $this->release($leave, $leave->status === 'PENDING' ? 'pending_halves' : 'used_halves');
            $leave->forceFill(['status' => 'CANCELLED', 'cancelled_at' => now()])->save();

            return $leave;
        });
        $this->audit->record('leave', 'leave.request', $leave->id, 'CANCEL');

        return ApiResponse::ok(self::presentRequest($leave), 'Leave cancelled');
    }

    // ── Internals ──────────────────────────────────────────────────────────

    private function decide(Request $request, string $id, string $status, ?string $note): JsonResponse
    {
        $leave = DB::transaction(function () use ($request, $id, $status, $note) {
            $leave = LeaveRequest::with('leaveType')->lockForUpdate()->findOrFail($id);
            if ($leave->user_id === $request->user()->id) {
                throw new AccessDeniedHttpException('You cannot approve or reject your own leave.');
            }
            if ($leave->status !== 'PENDING') {
                throw new ConflictHttpException('This request has already been '.strtolower($leave->status).'.');
            }
            if ($leave->leaveType->tracks_balance) {
                $balance = $this->balanceFor($leave->user_id, $leave->leaveType, $leave->start_date->year, lock: true);
                if ($balance) {
                    $balance->pending_halves = max(0, $balance->pending_halves - $leave->days_halves);
                    if ($status === 'APPROVED') {
                        $balance->used_halves += $leave->days_halves;
                    }
                    $balance->save();
                }
            }
            $leave->forceFill([
                'status' => $status,
                'decided_at' => now(),
                'decided_by' => $request->user()->id,
                'decided_by_name' => $request->user()->name,
                'decision_note' => $note,
            ])->save();

            return $leave;
        });
        $this->audit->record('leave', 'leave.request', $leave->id, $status === 'APPROVED' ? 'APPROVE' : 'REJECT');

        return ApiResponse::ok(self::presentRequest($leave), $status === 'APPROVED' ? 'Leave approved' : 'Leave rejected');
    }

    private function release(LeaveRequest $leave, string $column): void
    {
        if (! $leave->leaveType->tracks_balance) {
            return;
        }
        $balance = $this->balanceFor($leave->user_id, $leave->leaveType, $leave->start_date->year, lock: true);
        if ($balance) {
            $balance->{$column} = max(0, $balance->{$column} - $leave->days_halves);
            $balance->save();
        }
    }

    private function availableAfterApproval(LeaveRequest $r): float|int|null
    {
        if (! $r->leaveType->tracks_balance) {
            return null;
        }
        $balance = $this->balanceFor($r->user_id, $r->leaveType, $r->start_date->year);

        // Pending days are already deducted from "available".
        return $balance ? LeaveDays::toDays($balance->availableHalves()) : null;
    }

    private function balanceFor(string $userId, LeaveType $type, int $year, bool $lock = false): ?LeaveBalance
    {
        $query = LeaveBalance::where('user_id', $userId)->where('leave_type_id', $type->id)->where('year', $year);

        return ($lock ? $query->lockForUpdate() : $query)->first();
    }

    /**
     * Validate dates against the type and count working days.
     *
     * @param  array<string, mixed>  $data
     * @return array{0: LeaveType, 1: CarbonImmutable, 2: CarbonImmutable, 3: int}
     */
    private function measure(array $data): array
    {
        $type = LeaveType::findOrFail($data['leaveTypeId']);
        if (! $type->is_active) {
            throw ValidationException::withMessages(['leaveTypeId' => "{$type->name} is no longer offered."]);
        }
        $start = CarbonImmutable::parse($data['startDate']);
        $end = CarbonImmutable::parse($data['endDate']);
        $halfDay = (bool) ($data['halfDay'] ?? false);
        if ($start->year !== $end->year) {
            throw ValidationException::withMessages(['endDate' => 'Leave cannot cross into a new year. Make one request per year.']);
        }
        if ($start->diffInDays($end) > 92) {
            throw ValidationException::withMessages(['endDate' => 'A single request can cover at most three months.']);
        }
        if ($halfDay && ! $start->isSameDay($end)) {
            throw ValidationException::withMessages(['halfDay' => 'A half day must start and end on the same date.']);
        }
        if ($halfDay && ! $type->allow_half_day) {
            throw ValidationException::withMessages(['halfDay' => "{$type->name} cannot be taken as a half day."]);
        }
        $halves = LeaveDays::countHalves($start, $end, $halfDay);
        if ($halves === 0) {
            throw ValidationException::withMessages(['startDate' => 'Those dates are all weekends or holidays: no leave is needed.']);
        }

        return [$type, $start, $end, $halves];
    }

    /** @return array<string, mixed> */
    private function requestRules(): array
    {
        return [
            'leaveTypeId' => ['required', 'uuid', $this->inTenant('leave_types')],
            'startDate' => ['required', 'date_format:Y-m-d', 'after_or_equal:'.now()->subDays(30)->toDateString()],
            'endDate' => ['required', 'date_format:Y-m-d', 'after_or_equal:startDate'],
            'halfDay' => ['sometimes', 'boolean'],
        ];
    }

    /** @return array<string, mixed> */
    private function typeRules(?LeaveType $type): array
    {
        $req = $type ? 'sometimes' : 'required';
        // Codes are stored upper-case; compare them that way too ("sl" clashes with "SL").
        if (is_string(request()->input('code'))) {
            request()->merge(['code' => strtoupper(trim(request()->input('code')))]);
        }

        return [
            'name' => [$req, 'string', 'max:80'],
            'code' => [$req, 'string', 'max:12', 'regex:/^[A-Za-z0-9_-]+$/',
                Rule::unique('leave_types', 'code')->where('tenant_id', $this->tenantId())->ignore($type?->id)],
            'color' => ['nullable', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'isPaid' => ['sometimes', 'boolean'],
            'allowHalfDay' => ['sometimes', 'boolean'],
            'requiresApproval' => ['sometimes', 'boolean'],
            'tracksBalance' => ['sometimes', 'boolean'],
            'yearlyAllowance' => ['sometimes', 'nullable', self::HALF],
            'negativeCap' => ['sometimes', 'nullable', self::HALF],
            'isActive' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function typeColumns(array $data): array
    {
        $columns = $this->toColumns($data, [
            'name' => 'name', 'color' => 'color', 'isPaid' => 'is_paid', 'allowHalfDay' => 'allow_half_day',
            'requiresApproval' => 'requires_approval', 'tracksBalance' => 'tracks_balance', 'isActive' => 'is_active',
        ]);
        if (isset($data['code'])) {
            $columns['code'] = strtoupper($data['code']);
        }
        foreach (['yearlyAllowance' => 'yearly_allowance_halves', 'negativeCap' => 'negative_cap_halves'] as $wire => $column) {
            if (array_key_exists($wire, $data)) {
                $columns[$column] = LeaveDays::toHalves($data[$wire] ?? 0);
            }
        }

        return $columns;
    }

    /** @return list<string> */
    private function memberIds(): array
    {
        return User::query()
            ->whereHas('tenants', fn (Builder $q) => $q->whereKey($this->tenantId())->where('tenant_user.status', 'active'))
            ->pluck('id')->all();
    }

    /**
     * Whose leave is asked for: anyone else's needs an approver or HR.
     * With $all and no user, returns null (meaning everyone) once allowed.
     */
    private function subjectUser(?string $userId, bool $all = false): ?string
    {
        $me = request()->user()->id;
        if (! $all && ($userId === null || $userId === $me)) {
            return $me;
        }
        if (! $this->allows('leave.request.approve') && ! $this->allows('leave.policy.update')) {
            throw new AccessDeniedHttpException("Only approvers can view other people's leave.");
        }

        return $userId;
    }

    /** @return array<string, mixed> */
    public static function presentType(LeaveType $t): array
    {
        return [
            'id' => $t->id,
            'name' => $t->name,
            'code' => $t->code,
            'color' => $t->color,
            'isPaid' => $t->is_paid,
            'allowHalfDay' => $t->allow_half_day,
            'requiresApproval' => $t->requires_approval,
            'tracksBalance' => $t->tracks_balance,
            'yearlyAllowance' => LeaveDays::toDays($t->yearly_allowance_halves),
            'negativeCap' => LeaveDays::toDays($t->negative_cap_halves),
            'isActive' => $t->is_active,
            'updatedAt' => $t->updated_at?->toIso8601String(),
        ];
    }

    /** @return array<string, mixed> */
    private static function presentBalance(LeaveType $t, ?LeaveBalance $b, int $year): array
    {
        return [
            'id' => $b?->id,
            'leaveTypeId' => $t->id,
            'leaveTypeName' => $t->name,
            'code' => $t->code,
            'color' => $t->color,
            'tracked' => $t->tracks_balance,
            'year' => $year,
            'allocated' => LeaveDays::toDays($b?->allocated_halves ?? 0),
            'carryForward' => LeaveDays::toDays($b?->carry_forward_halves ?? 0),
            'adjustment' => LeaveDays::toDays($b?->adjustment_halves ?? 0),
            'used' => LeaveDays::toDays($b?->used_halves ?? 0),
            'pending' => LeaveDays::toDays($b?->pending_halves ?? 0),
            'available' => $b ? LeaveDays::toDays($b->availableHalves()) : null,
        ];
    }

    /** @return array<string, mixed> */
    public static function presentRequest(LeaveRequest $r): array
    {
        return [
            'id' => $r->id,
            'userId' => $r->user_id,
            'ownerName' => $r->owner_name,
            'leaveTypeId' => $r->leave_type_id,
            'leaveTypeName' => $r->leaveType?->name,
            'leaveTypeColor' => $r->leaveType?->color,
            'startDate' => self::date($r->start_date),
            'endDate' => self::date($r->end_date),
            'halfDay' => $r->half_day,
            'days' => LeaveDays::toDays($r->days_halves),
            'reason' => $r->reason,
            'status' => strtolower($r->status),
            'decidedAt' => $r->decided_at?->toIso8601String(),
            'decidedByName' => $r->decided_by_name,
            'decisionNote' => $r->decision_note,
            'createdAt' => $r->created_at?->toIso8601String(),
        ];
    }
}
