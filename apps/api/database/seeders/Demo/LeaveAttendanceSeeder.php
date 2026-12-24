<?php

namespace Database\Seeders\Demo;

use App\Models\AttendanceRecord;
use App\Models\AttendanceRegularization;
use App\Models\Holiday;
use App\Models\LeaveBalance;
use App\Models\LeaveRequest;
use App\Models\LeaveType;
use App\Support\LeaveDays;
use Carbon\CarbonImmutable;
use Carbon\CarbonPeriod;
use Illuminate\Database\Seeder;

/** Holidays, leave types, balances and requests; three weeks of attendance. */
class LeaveAttendanceSeeder extends Seeder
{
    private const HOLIDAYS = [
        '01-01' => ['New Year\'s Day', false], '01-26' => ['Republic Day', false], '05-01' => ['Labour Day', true],
        '08-15' => ['Independence Day', false], '10-02' => ['Gandhi Jayanti', false], '12-25' => ['Christmas Day', false],
    ];

    /** @var array<string, LeaveType> */
    private array $types = [];

    public function run(DemoWorld $world): void
    {
        // Last year too: leave and attendance seeded in January reach back into it.
        foreach ([$world->today->year - 1, $world->today->year, $world->today->year + 1] as $year) {
            foreach (self::HOLIDAYS as $date => [$name, $optional]) {
                Holiday::create(['name' => $name, 'date' => "{$year}-{$date}", 'is_optional' => $optional]);
            }
        }

        $this->types = [
            'CL' => LeaveType::create(['name' => 'Casual leave', 'code' => 'CL', 'color' => '#0ea5e9', 'yearly_allowance_halves' => 24]),
            'SL' => LeaveType::create(['name' => 'Sick leave', 'code' => 'SL', 'color' => '#f59e0b', 'yearly_allowance_halves' => 20]),
            'EL' => LeaveType::create(['name' => 'Earned leave', 'code' => 'EL', 'color' => '#22c55e', 'yearly_allowance_halves' => 30, 'allow_half_day' => false]),
            'UL' => LeaveType::create(['name' => 'Unpaid leave', 'code' => 'UL', 'color' => '#94a3b8', 'is_paid' => false, 'tracks_balance' => false]),
        ];
        foreach ($world->users as $user) {
            $this->balance($user->id, 'CL', $world->today->year);
            $this->balance($user->id, 'SL', $world->today->year);
            $this->balance($user->id, 'EL', $world->today->year);
        }

        // user, type, first day (offset), calendar days, half day, status, reason, decision note
        $requests = [
            ['owner', 'CL', -50, 2, false, 'APPROVED', 'Family function', null],
            ['rohan', 'SL', -11, 1, false, 'APPROVED', 'Fever', 'Get well soon.'],
            ['priya', 'EL', -60, 5, false, 'APPROVED', 'Holiday', null],
            ['vikram', 'CL', -15, 1, false, 'REJECTED', 'Personal work', 'Two people are already away that day.'],
            ['sara', 'EL', 14, 4, false, 'PENDING', 'Travelling home', null],
            ['arjun', 'CL', 7, 1, true, 'PENDING', 'Bank appointment', null],
            ['neha', 'EL', 28, 3, false, 'APPROVED', 'Short break', 'Enjoy!'],
        ];
        $away = [];
        foreach ($requests as [$who, $type, $offset, $days, $half, $status, $reason, $note]) {
            [$start, $end, $halves] = $this->dates($world, $offset, $days, $half);
            $approver = $who === 'owner' ? 'meera' : 'owner';
            $decided = $status !== 'PENDING';
            $filed = $offset < 0 ? CarbonImmutable::parse($start)->subDays(5)->setTime(10, 0) : $world->at(-3, 10);
            LeaveRequest::create([
                'user_id' => $world->id($who), 'owner_name' => $world->name($who), 'leave_type_id' => $this->types[$type]->id,
                'start_date' => $start, 'end_date' => $end, 'half_day' => $half, 'days_halves' => $halves, 'reason' => $reason, 'status' => $status,
                'decided_at' => $decided ? $filed->addDay() : null, 'decided_by' => $decided ? $world->id($approver) : null,
                'decided_by_name' => $decided ? $world->name($approver) : null, 'decision_note' => $note, 'created_at' => $filed,
            ]);
            // The balance a request counts against is the one of the year it starts in.
            $balance = $this->balance($world->id($who), $type, $start->year);
            match ($status) {
                'APPROVED' => $balance->increment('used_halves', $halves),
                'PENDING' => $balance->increment('pending_halves', $halves),
                default => null,
            };
            if ($status === 'APPROVED') {
                foreach (CarbonPeriod::create($start, $end) as $day) {
                    $away[$who][$day->toDateString()] = true;
                }
            }
        }

        $this->attendance($world, $away);
    }

    /**
     * First and last day of a request, moved by whole weeks (backwards for past
     * ones) until it has working days and stays inside one year, as the app requires.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable, 2: int}
     */
    private function dates(DemoWorld $world, int $offset, int $days, bool $half): array
    {
        $start = $world->day($offset)->startOfWeek(CarbonImmutable::MONDAY);
        if ($offset > 0 && $start->lte($world->today)) {
            $start = $start->addWeek();
        }
        while (true) {
            $end = $start->addDays($days - 1);
            $halves = LeaveDays::countHalves($start, $end, $half);
            if ($halves > 0 && $start->year === $end->year) {
                return [$start, $end, $halves];
            }
            $start = $offset < 0 ? $start->subWeek() : $start->addWeek();
        }
    }

    private function balance(string $userId, string $type, int $year): LeaveBalance
    {
        return LeaveBalance::firstOrCreate(
            ['user_id' => $userId, 'leave_type_id' => $this->types[$type]->id, 'year' => $year],
            ['allocated_halves' => $this->types[$type]->yearly_allowance_halves],
        );
    }

    /** @param  array<string, array<string, true>>  $away  user key => dates on approved leave */
    private function attendance(DemoWorld $world, array $away): void
    {
        $holidays = LeaveDays::holidays($world->day(-21), $world->today);
        $last = null;
        foreach (range(-21, -1) as $offset) {
            $day = $world->day($offset);
            $date = $day->toDateString();
            if ($day->isWeekend() || isset($holidays[$date])) {
                continue;
            }
            foreach (array_keys($world->users) as $i => $who) {
                if (isset($away[$who][$date])) {
                    continue;
                }
                // Varied but repeatable times: no two runs differ.
                $in = $day->setTime(9, 0)->addMinutes(crc32($i.$date) % 30);
                $minutes = 480 + crc32($date.$i) % 45;
                AttendanceRecord::create([
                    'user_id' => $world->id($who), 'owner_name' => $world->name($who), 'date' => $date,
                    'check_in' => $in, 'check_out' => $in->addMinutes($minutes), 'work_minutes' => $minutes,
                ]);
                if ($who === 'arjun') {
                    $last = $date;
                }
            }
        }

        // Arjun forgot to check out on the last working day and asks for a correction.
        if ($last !== null) {
            $record = AttendanceRecord::where('user_id', $world->id('arjun'))->whereDate('date', $last)->first();
            $record->update(['check_out' => null, 'work_minutes' => 0]);
            AttendanceRegularization::create([
                'user_id' => $world->id('arjun'), 'owner_name' => $world->name('arjun'), 'date' => $last,
                'requested_check_in' => $record->check_in, 'requested_check_out' => CarbonImmutable::parse($last)->setTime(18, 0),
                'reason' => 'Forgot to check out after a client visit.',
            ]);
        }
    }
}
