<?php

namespace Database\Seeders\Demo;

use App\Models\AttendanceRecord;
use App\Models\Timesheet;
use App\Models\TimesheetActivity;
use App\Models\TimesheetEntry;
use App\Support\LeaveDays;
use Carbon\CarbonImmutable;
use Illuminate\Database\Seeder;

/** Six weeks of timesheets: approved, submitted, sent back and this week's draft. */
class TimesheetSeeder extends Seeder
{
    /** user => [[project, task, minutes a day, billable], …] */
    private const WORK = [
        'owner' => [['storefront', 'copy', 120, true], ['handbook', 'intro', 90, false]],
        'neha' => [['storefront', 'totals', 180, true], ['fleet', 'feed', 240, true]],
        'rohan' => [['storefront', 'checkout', 270, true], ['fleet', 'feed', 210, true]],
        'sara' => [['storefront', 'cart', 180, true], ['booking', 'interviews', 90, true]],
    ];

    public function run(DemoWorld $world): void
    {
        $monday = $world->today->startOfWeek(CarbonImmutable::MONDAY);
        // Hours are only booked on days the person was at work (last three weeks have attendance).
        $worked = AttendanceRecord::all()->mapWithKeys(fn (AttendanceRecord $r) => [$r->user_id.$r->date->toDateString() => true]);
        $firstAttendance = $world->day(-21);
        $holidays = LeaveDays::holidays($monday->subWeeks(5), $world->today);

        foreach (self::WORK as $who => $work) {
            $userId = $world->id($who);
            foreach (range(-5, 0) as $week) {
                $start = $monday->addWeeks($week);
                $days = [];
                foreach (range(0, 4) as $i) {
                    $day = $start->addDays($i);
                    if ($day->lt($world->today) && ! isset($holidays[$day->toDateString()]) && ($day->lt($firstAttendance) || isset($worked[$userId.$day->toDateString()]))) {
                        $days[] = $day;
                    }
                }
                if ($days === []) {
                    continue;
                }

                $status = match (true) {
                    $week === 0 => 'DRAFT',
                    $week === -1 => $who === 'sara' ? 'REJECTED' : 'SUBMITTED',
                    default => 'APPROVED',
                };
                $decided = in_array($status, ['APPROVED', 'REJECTED'], true);
                $approver = $who === 'owner' ? 'neha' : 'owner';
                $note = $status === 'REJECTED' ? 'Please add what you worked on for Friday.' : null;
                // Sent in on Friday evening, decided on Sunday: always before today.
                $submittedAt = $start->addDays(4)->setTime(18, 0);
                $decidedAt = $start->addDays(6)->setTime(10, 0);
                $perDay = array_sum(array_column($work, 2));
                $billable = array_sum(array_map(fn ($w) => $w[3] ? $w[2] : 0, $work));

                $sheet = Timesheet::create([
                    'user_id' => $userId, 'owner_name' => $world->name($who), 'period_start' => $start, 'period_end' => $start->addDays(6), 'status' => $status,
                    'total_minutes' => $perDay * count($days), 'billable_minutes' => $billable * count($days),
                    'submitted_at' => $status === 'DRAFT' ? null : $submittedAt, 'decided_at' => $decided ? $decidedAt : null,
                    'decided_by' => $decided ? $world->id($approver) : null, 'decided_by_name' => $decided ? $world->name($approver) : null,
                    'decision_note' => $note, 'created_at' => $start->setTime(9, 0),
                ]);
                foreach ($days as $day) {
                    foreach ($work as [$project, $task, $minutes, $isBillable]) {
                        TimesheetEntry::create([
                            'timesheet_id' => $sheet->id, 'user_id' => $userId, 'date' => $day, 'project_id' => $world->projects[$project]->id,
                            'project_name' => $world->projects[$project]->name, 'task_id' => $world->tasks[$task]->id,
                            'task_key' => 'TASK-'.$world->tasks[$task]->number, 'task_title' => $world->tasks[$task]->title,
                            'minutes' => $minutes, 'billable' => $isBillable,
                        ]);
                    }
                }

                $log = fn (string $action, string $by, $at, ?string $text = null) => TimesheetActivity::create([
                    'timesheet_id' => $sheet->id, 'action' => $action, 'actor_id' => $world->id($by), 'actor_name' => $world->name($by), 'note' => $text, 'created_at' => $at,
                ]);
                $log('created', $who, $start->setTime(9, 0));
                if ($status !== 'DRAFT') {
                    $log('submitted', $who, $submittedAt);
                }
                if ($decided) {
                    $log(strtolower($status), $approver, $decidedAt, $note);
                }
            }
        }
    }
}
