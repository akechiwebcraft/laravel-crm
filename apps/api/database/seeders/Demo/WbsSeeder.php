<?php

namespace Database\Seeders\Demo;

use App\Models\WbsBaseline;
use App\Models\WbsDependency;
use App\Models\WbsEvent;
use App\Models\WbsMilestone;
use App\Models\WbsPlan;
use App\Models\WbsTask;
use Illuminate\Database\Seeder;

/** Two work plans: one approved with a baseline, one waiting for approval. */
class WbsSeeder extends Seeder
{
    /** milestone => [name, due offset, tasks[name, owner, status, hours, cost, start offset, end offset]] */
    private const FLEET = [
        ['Data in place', 5, [
            ['Agree on the data format', 'neha', 'DONE', 16, 960_00, -50, -45],
            ['Import vehicle positions', 'rohan', 'IN_PROGRESS', 60, 3_000_00, -20, 3],
            ['Trip history storage', 'rohan', 'NOT_STARTED', 40, 2_000_00, 4, 10],
        ]],
        ['Portal ready', 30, [
            ['Live map', 'rohan', 'NOT_STARTED', 56, 2_800_00, 8, 20],
            ['Delivery alerts', 'neha', 'NOT_STARTED', 32, 1_920_00, 18, 26],
        ]],
    ];

    private const BOOKING = [
        ['Discovery', 21, [
            ['Clinic interviews', 'sara', 'NOT_STARTED', 24, 1_080_00, 7, 14],
            ['Booking flow sketches', 'sara', 'NOT_STARTED', 30, 1_350_00, 14, 21],
        ]],
        ['First release', 80, [
            ['Online booking', 'rohan', 'NOT_STARTED', 90, 4_500_00, 22, 55],
            ['Reminders', 'rohan', 'NOT_STARTED', 40, 2_000_00, 56, 72],
        ]],
    ];

    public function run(DemoWorld $world): void
    {
        $this->plan($world, 'fleet', 'Fleet portal plan', 'APPROVED', -52, self::FLEET);
        $this->plan($world, 'booking', 'Booking system plan', 'IN_REVIEW', -3, self::BOOKING);
    }

    /** @param  list<array{0: string, 1: int, 2: list<array<int, mixed>>}>  $milestones */
    private function plan(DemoWorld $world, string $project, string $name, string $status, int $created, array $milestones): void
    {
        $approved = $status === 'APPROVED';
        $starts = array_merge(...array_map(fn ($m) => array_column($m[2], 5), $milestones));
        $ends = array_merge(...array_map(fn ($m) => array_column($m[2], 6), $milestones));
        $plan = WbsPlan::create([
            'project_id' => $world->projects[$project]->id, 'name' => $name, 'version' => '1.0', 'status' => $status, 'currency' => 'USD',
            'start_date' => $world->day(min($starts)), 'end_date' => $world->day(max($ends)), 'submitted_by' => $world->id('neha'), 'submitted_at' => $world->at($created + 1),
            'decided_by' => $approved ? $world->id('owner') : null, 'decided_at' => $approved ? $world->at($created + 2) : null, 'decision_note' => $approved ? 'Clear and realistic.' : null,
            'created_by' => $world->id('neha'), 'created_at' => $world->at($created),
        ]);

        $previous = null;
        $minutes = $cost = $count = 0;
        foreach ($milestones as $m => [$milestoneName, $due, $tasks]) {
            $milestone = WbsMilestone::create(['plan_id' => $plan->id, 'name' => $milestoneName, 'due_date' => $world->day($due), 'sort_order' => $m]);
            foreach ($tasks as $t => [$taskName, $who, $taskStatus, $hours, $taskCost, $start, $end]) {
                $task = WbsTask::create([
                    'plan_id' => $plan->id, 'milestone_id' => $milestone->id, 'wbs_code' => ($m + 1).'.'.($t + 1), 'name' => $taskName, 'owner_id' => $world->id($who), 'owner_name' => $world->name($who),
                    'status' => $taskStatus, 'minutes' => $hours * 60, 'cost_cents' => $taskCost, 'start_date' => $world->day($start), 'end_date' => $world->day($end), 'sort_order' => $count,
                ]);
                if ($previous) {
                    WbsDependency::create(['plan_id' => $plan->id, 'from_task_id' => $previous->id, 'to_task_id' => $task->id, 'type' => 'FS']);
                }
                $previous = $task;
                $minutes += $hours * 60;
                $cost += $taskCost;
                $count++;
            }
        }

        $log = fn (string $action, string $detail, string $who, int $day) => WbsEvent::create(['plan_id' => $plan->id, 'action' => $action, 'detail' => $detail, 'actor_id' => $world->id($who), 'actor_name' => $world->name($who), 'created_at' => $world->at($day)]);
        $log('created', 'Plan created', 'neha', $created);
        $log('submitted', 'Submitted for approval', 'neha', $created + 1);
        if ($approved) {
            $log('approved', $plan->decision_note, 'owner', $created + 2);
            WbsBaseline::create(['plan_id' => $plan->id, 'label' => 'Approved 1.0', 'total_minutes' => $minutes, 'total_cost_cents' => $cost, 'task_count' => $count, 'captured_by' => $world->id('owner'), 'created_at' => $world->at($created + 2)]);
        }
    }
}
