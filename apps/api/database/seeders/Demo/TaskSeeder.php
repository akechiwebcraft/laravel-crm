<?php

namespace Database\Seeders\Demo;

use App\Models\Sprint;
use App\Models\Task;
use App\Models\TaskChecklistItem;
use App\Models\TaskComment;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/** Sprints and a filled task board, with checklists, comments and blockers. */
class TaskSeeder extends Seeder
{
    /** key => title, project, sprint, type, status, priority, assignee, points, due offset, labels */
    private const TASKS = [
        'search' => ['Add filters to product search', 'storefront', 'previous', 'STORY', 'done', 'HIGH', 'rohan', 5, -16, ['search']],
        'images' => ['Compress product images', 'storefront', 'previous', 'TASK', 'done', 'MEDIUM', 'rohan', 3, -15, ['performance']],
        'cart' => ['Design the new cart page', 'storefront', 'previous', 'STORY', 'done', 'HIGH', 'sara', 5, -14, ['design']],
        'checkout' => ['Build the one-page checkout', 'storefront', 'current', 'STORY', 'in_progress', 'URGENT', 'rohan', 8, 3, ['checkout']],
        'payment' => ['Connect the payment provider', 'storefront', 'current', 'TASK', 'todo', 'HIGH', 'rohan', 5, 6, ['checkout']],
        'totals' => ['Cart total is wrong with two coupons', 'storefront', 'current', 'BUG', 'review', 'HIGH', 'neha', 2, 1, ['checkout', 'bug']],
        'copy' => ['Review the checkout texts', 'storefront', 'current', 'TASK', 'todo', 'LOW', 'owner', 1, 5, ['content']],
        'emails' => ['Order confirmation emails', 'storefront', 'next', 'STORY', 'backlog', 'MEDIUM', null, 3, null, ['email']],
        'feed' => ['Import the vehicle position feed', 'fleet', null, 'TASK', 'in_progress', 'URGENT', 'rohan', 8, -1, ['integration']],
        'map' => ['Live map of all vehicles', 'fleet', null, 'STORY', 'todo', 'HIGH', 'rohan', 8, 7, ['map']],
        'alerts' => ['Late delivery alerts', 'fleet', null, 'STORY', 'backlog', 'MEDIUM', null, 5, null, ['alerts']],
        'interviews' => ['Interview two clinic receptionists', 'booking', null, 'TASK', 'todo', 'MEDIUM', 'sara', 2, 9, ['research']],
        'leavepolicy' => ['Write the leave chapter', 'handbook', null, 'TASK', 'review', 'LOW', 'meera', 2, 4, ['writing']],
        'intro' => ['Approve the welcome text', 'handbook', null, 'TASK', 'todo', 'LOW', 'owner', 1, 2, ['writing']],
        'casestudy' => ['Publish the Northwind case study', 'website', null, 'TASK', 'done', 'MEDIUM', 'sara', 2, -32, ['content']],
    ];

    public function run(DemoWorld $world): void
    {
        $storefront = $world->projects['storefront']->id;
        $sprints = [
            'previous' => Sprint::create(['project_id' => $storefront, 'name' => 'Sprint 5', 'goal' => 'Faster search and a new cart design', 'status' => 'COMPLETED', 'start_date' => $world->day(-21), 'end_date' => $world->day(-8)]),
            'current' => Sprint::create(['project_id' => $storefront, 'name' => 'Sprint 6', 'goal' => 'Customers can pay on one page', 'status' => 'ACTIVE', 'start_date' => $world->day(-7), 'end_date' => $world->day(6)]),
            'next' => Sprint::create(['project_id' => $storefront, 'name' => 'Sprint 7', 'goal' => 'Order emails and polish', 'status' => 'PLANNED', 'start_date' => $world->day(7), 'end_date' => $world->day(20)]),
        ];

        $number = 0;
        $positions = [];
        foreach (self::TASKS as $key => [$title, $project, $sprint, $type, $status, $priority, $who, $points, $due, $labels]) {
            $positions[$status] = ($positions[$status] ?? -1) + 1;
            $done = $status === 'done';
            $world->tasks[$key] = Task::create([
                'number' => ++$number, 'title' => $title, 'type' => $type, 'status' => $status, 'priority' => $priority,
                'project_id' => $world->projects[$project]->id, 'sprint_id' => $sprint ? $sprints[$sprint]->id : null,
                'assignee_id' => $who ? $world->id($who) : null, 'assignee_name' => $who ? $world->name($who) : null,
                'story_points' => $points, 'position' => $positions[$status], 'due_date' => $due === null ? null : $world->day($due),
                'start_date' => $due === null ? null : $world->day($due - 7), 'completed_at' => $done ? $world->at($due - 1, 16) : null,
                'labels' => $labels, 'created_by' => $world->id('neha'), 'created_at' => $world->at(min(-8, ($due ?? 0) - 12), 9, $number),
            ]);
        }

        foreach ([['checkout', 'Address form', true], ['checkout', 'Delivery options', true], ['checkout', 'Payment section', false], ['checkout', 'Works on a phone', false], ['feed', 'Agree on the file format', true], ['feed', 'Import the first day of data', false]] as $i => [$task, $text, $done]) {
            TaskChecklistItem::create(['task_id' => $world->tasks[$task]->id, 'text' => $text, 'done' => $done, 'position' => $i]);
        }
        foreach ([['checkout', 'sara', 'I added the error states to the design.', -3], ['checkout', 'rohan', 'Thanks, building them today.', -2], ['totals', 'rohan', 'Found it: the second coupon was applied before tax.', -1], ['copy', 'neha', 'Could you check the refund wording?', -1]] as [$task, $who, $body, $day]) {
            TaskComment::create(['task_id' => $world->tasks[$task]->id, 'author_id' => $world->id($who), 'author_name' => $world->name($who), 'body' => $body, 'created_at' => $world->at($day, 13)]);
        }
        foreach ([['payment', 'checkout'], ['map', 'feed']] as [$task, $blockedBy]) {
            DB::table('task_dependencies')->insert([
                'tenant_id' => $world->tenant->id, 'task_id' => $world->tasks[$task]->id, 'blocked_by_id' => $world->tasks[$blockedBy]->id,
                'created_by' => $world->id('neha'), 'created_at' => $world->at(-7),
            ]);
        }
    }
}
