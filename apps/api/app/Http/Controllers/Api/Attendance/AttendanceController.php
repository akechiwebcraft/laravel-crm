<?php

namespace App\Http\Controllers\Api\Attendance;

use App\Http\Controllers\Api\ApiController;
use App\Models\AttendanceRecord;
use App\Models\AttendanceRegularization;
use App\Models\LeaveRequest;
use App\Models\User;
use App\Support\ApiResponse;
use App\Support\LeaveDays;
use App\Support\Pagination;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Attendance, ported from services/attendance-service.
 *
 * Check-in/out times are always the server's clock; the client only says
 * which calendar day it is where the employee is (the API runs in UTC and an
 * Indian morning is still "yesterday" there), and that day must be within a
 * day of the server's. Node accepted any date for check-in.
 *
 * Corrections go through a regularization that someone else approves; it may
 * also fill a day with no record at all (Node required one to exist, which
 * made a forgotten check-in impossible to fix).
 */
class AttendanceController extends ApiController
{
    // ── My attendance ──────────────────────────────────────────────────────

    /** A month, day by day: present / leave / holiday / weekend / absent / upcoming. */
    public function month(Request $request): JsonResponse
    {
        $data = $request->validate([
            'month' => ['nullable', 'date_format:Y-m'],
            'userId' => ['nullable', 'uuid'],
            'today' => ['nullable', 'date_format:Y-m-d'],
        ]);
        $userId = $this->subjectUser($data['userId'] ?? null);
        $first = CarbonImmutable::parse(($data['month'] ?? now()->format('Y-m')).'-01');
        $last = $first->endOfMonth()->startOfDay();
        $today = $this->localToday($data['today'] ?? null);

        $records = AttendanceRecord::where('user_id', $userId)
            ->whereDate('date', '>=', $first->toDateString())->whereDate('date', '<=', $last->toDateString())
            ->get()->keyBy(fn (AttendanceRecord $r) => $r->date->toDateString());
        $holidays = LeaveDays::holidays($first, $last);
        $leaves = LeaveRequest::with('leaveType')->where('user_id', $userId)->where('status', 'APPROVED')
            ->whereDate('end_date', '>=', $first->toDateString())->whereDate('start_date', '<=', $last->toDateString())->get();

        $days = [];
        $totals = ['present' => 0, 'absent' => 0, 'leave' => 0, 'holiday' => 0, 'workMinutes' => 0];
        foreach (CarbonPeriod::create($first, $last) as $d) {
            $day = CarbonImmutable::instance($d);
            $key = $day->toDateString();
            $record = $records->get($key);
            $leave = $leaves->first(fn (LeaveRequest $l) => $l->start_date->toDateString() <= $key && $l->end_date->toDateString() >= $key);
            $status = match (true) {
                $record?->check_in !== null => 'present',
                isset($holidays[$key]) => 'holiday',
                $day->isWeekend() => 'weekend',
                $leave !== null => 'leave',
                $key >= $today => 'upcoming',
                default => 'absent',
            };
            if (in_array($status, ['present', 'absent', 'holiday'], true)) {
                $totals[$status]++;
            }
            if ($leave !== null && ! $day->isWeekend() && ! isset($holidays[$key])) {
                $totals['leave'] += $leave->half_day ? 0.5 : 1;
            }
            $totals['workMinutes'] += $record?->work_minutes ?? 0;
            $days[] = [
                'date' => $key,
                'status' => $status,
                'checkIn' => $record?->check_in?->toIso8601String(),
                'checkOut' => $record?->check_out?->toIso8601String(),
                'workMinutes' => $record?->work_minutes ?? 0,
                'regularized' => (bool) $record?->regularized,
                'holiday' => $holidays[$key] ?? null,
                'leave' => $leave ? ['type' => $leave->leaveType?->name, 'halfDay' => $leave->half_day] : null,
            ];
        }

        return ApiResponse::ok(['month' => $first->format('Y-m'), 'userId' => $userId, 'totals' => $totals, 'days' => $days]);
    }

    /** The caller's record for their local today (null when not checked in). */
    public function today(Request $request): JsonResponse
    {
        $day = $this->localToday($request->validate(['date' => ['nullable', 'date_format:Y-m-d']])['date'] ?? null);
        $record = AttendanceRecord::where('user_id', $request->user()->id)->whereDate('date', $day)->first();

        return ApiResponse::ok(['date' => $day, 'record' => $record ? self::presentRecord($record) : null]);
    }

    public function checkIn(Request $request): JsonResponse
    {
        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d'], 'notes' => ['nullable', 'string', 'max:500']]);
        $day = $this->localToday($data['date']);
        $user = $request->user();

        try {
            $record = DB::transaction(function () use ($user, $day, $data) {
                $record = AttendanceRecord::where('user_id', $user->id)->whereDate('date', $day)->lockForUpdate()->first();
                if ($record?->check_in) {
                    throw new ConflictHttpException('You already checked in at '.$record->check_in->toTimeString('minute').' UTC today.');
                }
                $record ??= new AttendanceRecord(['user_id' => $user->id, 'owner_name' => $user->name, 'date' => $day]);
                $record->fill(['check_in' => now(), 'notes' => $data['notes'] ?? $record->notes])->save();

                return $record;
            });
        } catch (UniqueConstraintViolationException) {
            throw new ConflictHttpException('You already checked in today.');
        }
        $this->audit->record('attendance', 'attendance.record', $record->id, 'CHECK_IN');

        return ApiResponse::created(self::presentRecord($record), 'Checked in');
    }

    public function checkOut(Request $request): JsonResponse
    {
        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d'], 'notes' => ['nullable', 'string', 'max:500']]);
        $day = $this->localToday($data['date']);

        $record = DB::transaction(function () use ($request, $day, $data) {
            $record = AttendanceRecord::where('user_id', $request->user()->id)->whereDate('date', $day)->lockForUpdate()->first();
            if (! $record?->check_in) {
                throw new ConflictHttpException('Check in first.');
            }
            if ($record->check_out) {
                throw new ConflictHttpException('You already checked out today. Request a correction to change it.');
            }
            $out = now();
            $record->fill([
                'check_out' => $out,
                'work_minutes' => self::minutesBetween($record->check_in, $out),
                'notes' => $data['notes'] ?? $record->notes,
            ])->save();

            return $record;
        });
        $this->audit->record('attendance', 'attendance.record', $record->id, 'CHECK_OUT', ['workMinutes' => $record->work_minutes]);

        return ApiResponse::ok(self::presentRecord($record), 'Checked out');
    }

    // ── Team ───────────────────────────────────────────────────────────────

    /** Every active member on one day: in, out, on leave, or not in. */
    public function team(Request $request): JsonResponse
    {
        $day = $request->validate(['date' => ['nullable', 'date_format:Y-m-d']])['date'] ?? now()->toDateString();
        $members = User::query()
            ->whereHas('tenants', fn (Builder $q) => $q->whereKey($this->tenantId())->where('tenant_user.status', 'active'))
            ->orderBy('name')->get(['id', 'name']);
        $records = AttendanceRecord::whereDate('date', $day)->get()->keyBy('user_id');
        $leaves = LeaveRequest::with('leaveType')->where('status', 'APPROVED')
            ->whereDate('start_date', '<=', $day)->whereDate('end_date', '>=', $day)->get()->keyBy('user_id');

        $rows = $members->map(function (User $u) use ($records, $leaves) {
            $record = $records->get($u->id);
            $leave = $leaves->get($u->id);

            return [
                'userId' => $u->id,
                'name' => $u->name,
                'state' => match (true) {
                    $record?->check_out !== null => 'checked_out',
                    $record?->check_in !== null => 'checked_in',
                    $leave !== null => 'on_leave',
                    default => 'not_in',
                },
                'checkIn' => $record?->check_in?->toIso8601String(),
                'checkOut' => $record?->check_out?->toIso8601String(),
                'workMinutes' => $record?->work_minutes ?? 0,
                'leaveType' => $leave?->leaveType?->name,
            ];
        });

        return ApiResponse::ok(['date' => $day, 'members' => $rows->values()]);
    }

    // ── Regularizations ────────────────────────────────────────────────────

    public function regularizations(Request $request): JsonResponse
    {
        $query = AttendanceRegularization::query();
        if ($request->query('scope') === 'all') {
            if (! $this->allows('attendance.record.approve')) {
                throw new AccessDeniedHttpException("Only approvers can see other people's corrections.");
            }
        } else {
            $query->where('user_id', $request->user()->id);
        }
        $status = strtoupper((string) $request->query('status'));
        if (in_array($status, AttendanceRegularization::STATUSES, true)) {
            $query->where('status', $status);
        }
        Pagination::applySort($query, $request->query('sort') ?: '-createdAt', ['createdAt' => 'created_at', 'date' => 'date', 'ownerName' => 'owner_name']);
        [$items, $meta] = Pagination::paginate($query, $request, self::presentRegularization(...));

        return ApiResponse::ok($items, 'OK', ['pagination' => $meta]);
    }

    public function pendingRegularizations(Request $request): JsonResponse
    {
        $items = AttendanceRegularization::where('status', 'PENDING')->where('user_id', '!=', $request->user()->id)
            ->orderBy('created_at')->limit(200)->get();

        return ApiResponse::ok($items->map(self::presentRegularization(...))->values());
    }

    public function requestRegularization(Request $request): JsonResponse
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'before_or_equal:'.now()->addDay()->toDateString(), 'after_or_equal:'.now()->subDays(60)->toDateString()],
            'checkIn' => ['required', 'date'],
            'checkOut' => ['required', 'date', 'after:checkIn'],
            'reason' => ['required', 'string', 'min:3', 'max:1000'],
        ], ['date.after_or_equal' => 'Corrections can go back at most 60 days.', 'checkOut.after' => 'Check-out must be after check-in.']);
        $in = CarbonImmutable::parse($data['checkIn']);
        $out = CarbonImmutable::parse($data['checkOut']);
        $day = CarbonImmutable::parse($data['date']);
        if ($out->isFuture()) {
            throw ValidationException::withMessages(['checkOut' => 'Check-out cannot be in the future.']);
        }
        if ($in->diffInMinutes($out) > 24 * 60) {
            throw ValidationException::withMessages(['checkOut' => 'A day cannot be longer than 24 hours.']);
        }
        // The times must belong to that calendar day in some timezone (UTC-12 .. UTC+14).
        if ($in->lt($day->subHours(14)) || $in->gt($day->addDay()->addHours(12))) {
            throw ValidationException::withMessages(['checkIn' => 'The check-in time is not on '.$day->format('M j').'.']);
        }
        $user = $request->user();

        $reg = DB::transaction(function () use ($user, $data, $in, $out) {
            $exists = AttendanceRegularization::where('user_id', $user->id)->whereDate('date', $data['date'])
                ->where('status', 'PENDING')->lockForUpdate()->exists();
            if ($exists) {
                throw new ConflictHttpException('You already have a pending correction for that day.');
            }

            return AttendanceRegularization::create([
                'user_id' => $user->id,
                'owner_name' => $user->name,
                'date' => $data['date'],
                'requested_check_in' => $in,
                'requested_check_out' => $out,
                'reason' => trim($data['reason']),
            ]);
        });
        $this->audit->record('attendance', 'attendance.regularization', $reg->id, 'CREATE', ['date' => $data['date']]);

        return ApiResponse::created(self::presentRegularization($reg), 'Correction requested');
    }

    public function approveRegularization(Request $request, string $id): JsonResponse
    {
        $note = $request->validate(['note' => ['nullable', 'string', 'max:1000']])['note'] ?? null;

        return $this->decide($request, $id, 'APPROVED', $note);
    }

    public function rejectRegularization(Request $request, string $id): JsonResponse
    {
        $note = $request->validate(['note' => ['required', 'string', 'min:3', 'max:1000']])['note'];

        return $this->decide($request, $id, 'REJECTED', $note);
    }

    // ── Internals ──────────────────────────────────────────────────────────

    private function decide(Request $request, string $id, string $status, ?string $note): JsonResponse
    {
        $reg = DB::transaction(function () use ($request, $id, $status, $note) {
            $reg = AttendanceRegularization::lockForUpdate()->findOrFail($id);
            if ($reg->user_id === $request->user()->id) {
                throw new AccessDeniedHttpException('You cannot decide your own correction.');
            }
            if ($reg->status !== 'PENDING') {
                throw new ConflictHttpException('This correction has already been '.strtolower($reg->status).'.');
            }
            if ($status === 'APPROVED') {
                $record = AttendanceRecord::where('user_id', $reg->user_id)->whereDate('date', $reg->date)->lockForUpdate()->first()
                    ?? new AttendanceRecord(['user_id' => $reg->user_id, 'owner_name' => $reg->owner_name, 'date' => $reg->date->toDateString()]);
                $record->fill([
                    'check_in' => $reg->requested_check_in,
                    'check_out' => $reg->requested_check_out,
                    'work_minutes' => self::minutesBetween($reg->requested_check_in, $reg->requested_check_out),
                    'regularized' => true,
                ])->save();
            }
            $reg->forceFill([
                'status' => $status,
                'decided_at' => now(),
                'decided_by' => $request->user()->id,
                'decided_by_name' => $request->user()->name,
                'decision_note' => $note,
            ])->save();

            return $reg;
        });
        $this->audit->record('attendance', 'attendance.regularization', $reg->id, $status === 'APPROVED' ? 'APPROVE' : 'REJECT');

        return ApiResponse::ok(self::presentRegularization($reg), $status === 'APPROVED' ? 'Correction approved' : 'Correction rejected');
    }

    /** The employee's calendar day, which must be within a day of the server's (UTC) date. */
    private function localToday(?string $date): string
    {
        $server = now()->startOfDay();
        if ($date === null) {
            return $server->toDateString();
        }
        $day = CarbonImmutable::parse($date);
        if (abs($server->diffInDays($day, false)) > 1) {
            throw ValidationException::withMessages(['date' => 'That is not today. Request a correction for other days.']);
        }

        return $day->toDateString();
    }

    private function subjectUser(?string $userId): string
    {
        $me = request()->user()->id;
        if ($userId === null || $userId === $me) {
            return $me;
        }
        if (! $this->allows('attendance.record.approve')) {
            throw new AccessDeniedHttpException("Only approvers can view other people's attendance.");
        }

        return $userId;
    }

    private static function minutesBetween(\DateTimeInterface $in, \DateTimeInterface $out): int
    {
        return (int) min(24 * 60, max(0, intdiv($out->getTimestamp() - $in->getTimestamp(), 60)));
    }

    /** @return array<string, mixed> */
    private static function presentRecord(AttendanceRecord $r): array
    {
        return [
            'id' => $r->id,
            'date' => self::date($r->date),
            'checkIn' => $r->check_in?->toIso8601String(),
            'checkOut' => $r->check_out?->toIso8601String(),
            'workMinutes' => $r->work_minutes,
            'notes' => $r->notes,
            'regularized' => $r->regularized,
        ];
    }

    /** @return array<string, mixed> */
    private static function presentRegularization(AttendanceRegularization $r): array
    {
        return [
            'id' => $r->id,
            'userId' => $r->user_id,
            'ownerName' => $r->owner_name,
            'date' => self::date($r->date),
            'checkIn' => $r->requested_check_in?->toIso8601String(),
            'checkOut' => $r->requested_check_out?->toIso8601String(),
            'reason' => $r->reason,
            'status' => strtolower($r->status),
            'decidedByName' => $r->decided_by_name,
            'decisionNote' => $r->decision_note,
            'createdAt' => $r->created_at?->toIso8601String(),
        ];
    }
}
