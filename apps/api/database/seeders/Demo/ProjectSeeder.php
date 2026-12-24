<?php

namespace Database\Seeders\Demo;

use App\Models\Project;
use App\Models\ProjectComment;
use App\Models\ProjectMember;
use App\Models\ProjectRequest;
use Illuminate\Database\Seeder;

/** Client and internal projects with their teams, plus project requests. */
class ProjectSeeder extends Seeder
{
    /** key => name, code, client, status, priority, progress, budget, start, due, team[user => role], description */
    private const PROJECTS = [
        'storefront' => ['Storefront redesign', 'NRW-01', 'northwind', 'ACTIVE', 'HIGH', 65, 48_000_00, -90, 25, ['neha' => 'OWNER', 'rohan' => 'MEMBER', 'sara' => 'MEMBER', 'owner' => 'MANAGER'], 'New storefront with faster search and a simpler checkout.'],
        'fleet' => ['Fleet tracking portal', 'BPL-01', 'bluepeak', 'AT_RISK', 'CRITICAL', 40, 72_000_00, -55, 10, ['neha' => 'OWNER', 'rohan' => 'MEMBER', 'owner' => 'VIEWER'], 'Live vehicle positions, trip history and delivery alerts.'],
        'booking' => ['Appointment booking', 'SRC-01', 'sunrise', 'PLANNING', 'MEDIUM', 5, 36_000_00, 7, 80, ['neha' => 'OWNER', 'sara' => 'MEMBER'], 'Online booking and reminders for five clinics.'],
        'website' => ['Company website refresh', 'INT-01', null, 'COMPLETED', 'LOW', 100, 6_000_00, -140, -30, ['sara' => 'OWNER', 'rohan' => 'MEMBER'], 'New look and case studies for our own site.'],
        'handbook' => ['Employee handbook', 'INT-02', null, 'ACTIVE', 'LOW', 50, null, -20, 40, ['meera' => 'OWNER', 'owner' => 'MANAGER'], 'One place for policies, benefits and how we work.'],
    ];

    public function run(DemoWorld $world): void
    {
        foreach (self::PROJECTS as $key => [$name, $code, $client, $status, $priority, $progress, $budget, $start, $due, $team, $description]) {
            $company = $client ? $world->companies[$client] : null;
            $project = Project::create([
                'name' => $name, 'code' => $code, 'client_id' => $company?->id, 'client_name' => $company?->name, 'description' => $description,
                'status' => $status, 'priority' => $priority, 'progress' => $progress, 'budget_cents' => $budget, 'currency' => 'USD',
                'start_date' => $world->day($start), 'due_date' => $world->day($due), 'is_internal' => $company === null,
                'created_by' => $world->id('owner'), 'created_at' => $world->at(min($start, -5)),
            ]);
            $world->projects[$key] = $project;
            foreach ($team as $who => $role) {
                ProjectMember::create(['project_id' => $project->id, 'user_id' => $world->id($who), 'role' => $role]);
            }
        }

        $comments = [
            ['storefront', 'sara', 'Checkout screens are ready for review.', -6],
            ['storefront', 'neha', 'Looks good. Let us test it with real product names before we build.', -5],
            ['fleet', 'neha', 'Marked at risk: the vehicle data feed is a week late.', -2],
        ];
        foreach ($comments as [$project, $who, $body, $day]) {
            ProjectComment::create(['project_id' => $world->projects[$project]->id, 'author_id' => $world->id($who), 'author_name' => $world->name($who), 'body' => $body, 'created_at' => $world->at($day, 12)]);
        }

        // title, description, status, priority, department, requested by, budget, note, project
        $requests = [
            ['Self-service password help page', 'Would remove about a third of our support tickets.', 'SUBMITTED', 'HIGH', 'Support', 'vikram', 4_000_00, null, null],
            ['Sales territory map', 'Show accounts by region on a map.', 'IN_REVIEW', 'MEDIUM', 'Sales', 'priya', 7_500_00, null, null],
            ['Company website refresh', 'The current site no longer shows what we do.', 'APPROVED', 'LOW', 'Design', 'sara', 6_000_00, 'Go ahead, keep it small.', 'website'],
            ['Custom chat app', 'Our own chat tool for the team.', 'REJECTED', 'LOW', 'Engineering', 'rohan', 30_000_00, 'An existing tool covers this.', null],
            ['Interview scorecards', 'Shared scorecards so interviews are comparable.', 'DRAFT', 'MEDIUM', 'People', 'meera', null, null, null],
        ];
        foreach ($requests as $i => [$title, $description, $status, $priority, $department, $who, $budget, $note, $project]) {
            $decided = in_array($status, ['APPROVED', 'REJECTED'], true);
            ProjectRequest::create([
                'title' => $title, 'description' => $description, 'status' => $status, 'priority' => $priority, 'department' => $department,
                'requested_by_id' => $world->id($who), 'requested_by' => $world->name($who), 'budget_cents' => $budget, 'currency' => 'USD',
                'decided_by' => $decided ? $world->name('owner') : null, 'decided_at' => $decided ? $world->at(-145 + $i) : null, 'decision_note' => $note,
                'project_id' => $project ? $world->projects[$project]->id : null, 'created_at' => $decided ? $world->at(-150 + $i) : $world->at(-6 + $i),
            ]);
        }
    }
}
