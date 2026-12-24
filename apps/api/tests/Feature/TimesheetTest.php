<?php

namespace Tests\Feature;

use App\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class TimesheetTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // A Wednesday: the week runs Mon 2026-12-14 .. Sun 2026-12-20.
        $this->travelTo('2026-12-16 10:00:00');
    }

    private function log(array $data): TestResponse
    {
        return $this->postJson('/api/v1/timesheets/entries', $data);
    }

    public function test_logging_time_creates_the_week_rolls_up_and_snapshots_links(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant, 'member'), $tenant);

        // Nothing logged yet: the week is a virtual draft, not a row.
        $this->getJson('/api/v1/timesheets/week?date=2026-12-16')
            ->assertOk()->assertJsonPath('data.id', null)
            ->assertJsonPath('data.periodStart', '2026-12-14')->assertJsonPath('data.periodEnd', '2026-12-20');

        $this->actingInTenant($owner = $this->makeMember($tenant), $tenant);
        $project = $this->postJson('/api/v1/projects', ['name' => 'Website rebuild'])->json('data.id');
        $task = $this->postJson('/api/v1/tasks', ['title' => 'Hero banner', 'projectId' => $project])->json('data.id');

        $this->log(['date' => '2026-12-14', 'minutes' => 90, 'taskId' => $task, 'note' => 'layout'])
            ->assertCreated()
            ->assertJsonPath('data.projectName', 'Website rebuild')   // the task's project
            ->assertJsonPath('data.taskKey', 'TASK-1')
            ->assertJsonPath('data.taskTitle', 'Hero banner');
        $entry = $this->log(['date' => '2026-12-15', 'minutes' => 30, 'billable' => false])->json('data.id');

        $week = $this->getJson('/api/v1/timesheets/week')->assertOk()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.totalMinutes', 120)
            ->assertJsonPath('data.billableMinutes', 90)
            ->assertJsonCount(2, 'data.entries')
            ->json('data');

        // Moving an entry into last week moves it to that week's timesheet.
        $this->patchJson("/api/v1/timesheets/entries/{$entry}", ['date' => '2026-12-11'])->assertOk();
        $this->getJson('/api/v1/timesheets/week')->assertJsonPath('data.totalMinutes', 90);
        $this->getJson('/api/v1/timesheets/week?date=2026-12-11')
            ->assertJsonPath('data.periodStart', '2026-12-07')->assertJsonPath('data.totalMinutes', 30);
        $this->getJson('/api/v1/timesheets')->assertJsonCount(2, 'data');

        // Future dates, zero minutes, foreign tasks and > 24h a day are refused.
        $this->log(['date' => '2026-12-17', 'minutes' => 60])->assertStatus(422);
        $this->log(['date' => '2026-12-14', 'minutes' => 0])->assertStatus(422);
        $this->log(['date' => '2026-12-14', 'minutes' => 23 * 60])->assertStatus(422)->assertJsonPath('errors.0.field', 'minutes');

        $summary = $this->getJson('/api/v1/timesheets/summary?from=2026-12-07&to=2026-12-20')->assertOk()->json('data');
        $this->assertSame(120, $summary['totalMinutes']);
        $this->assertSame(90, $summary['billableMinutes']);
        $this->assertSame(['Website rebuild', 'No project'], array_column($summary['byProject'], 'projectName'));

        $this->assertNotNull($week['id']);
        $this->assertDatabaseHas('audit_logs', ['entity' => 'timesheet.entry', 'action' => 'CREATE', 'user_id' => $owner->id]);
    }

    public function test_submit_lock_recall_and_approval_workflow(): void
    {
        $tenant = $this->makeTenant();
        $member = $this->makeMember($tenant, 'member');
        $approver = $this->makeMember($tenant, 'admin');

        $this->actingInTenant($member, $tenant);
        $sheet = $this->getJson('/api/v1/timesheets/week')->json('data');
        $entry = $this->log(['date' => '2026-12-14', 'minutes' => 480])->json('data.id');
        $sheet = $this->getJson('/api/v1/timesheets/week')->json('data.id');

        $this->postJson("/api/v1/timesheets/{$sheet}/submit")->assertOk()->assertJsonPath('data.status', 'submitted');
        $this->postJson("/api/v1/timesheets/{$sheet}/submit")->assertStatus(409);
        // A submitted week is locked for edits until recalled.
        $this->log(['date' => '2026-12-15', 'minutes' => 60])->assertStatus(409);
        $this->patchJson("/api/v1/timesheets/entries/{$entry}", ['minutes' => 60])->assertStatus(409);
        // Members cannot approve, even someone else's.
        $this->postJson("/api/v1/timesheets/{$sheet}/approve")->assertForbidden();

        $this->postJson("/api/v1/timesheets/{$sheet}/recall")->assertOk()->assertJsonPath('data.status', 'draft');
        $this->patchJson("/api/v1/timesheets/entries/{$entry}", ['minutes' => 420])->assertOk();
        $this->postJson("/api/v1/timesheets/{$sheet}/submit")->assertOk();

        $this->actingInTenant($approver, $tenant);
        $this->getJson('/api/v1/timesheets/approvals/pending')->assertJsonCount(1, 'data')->assertJsonPath('data.0.totalMinutes', 420);
        $this->postJson("/api/v1/timesheets/{$sheet}/reject")->assertStatus(422); // a reason is required
        $this->postJson("/api/v1/timesheets/{$sheet}/reject", ['note' => 'Split Monday by project'])
            ->assertOk()->assertJsonPath('data.status', 'rejected')->assertJsonPath('data.decisionNote', 'Split Monday by project');

        $this->actingInTenant($member, $tenant);
        $this->log(['date' => '2026-12-15', 'minutes' => 60])->assertCreated(); // rejected is editable again
        $this->postJson("/api/v1/timesheets/{$sheet}/submit")->assertOk()->assertJsonPath('data.decisionNote', null);

        $this->actingInTenant($approver, $tenant);
        $this->postJson("/api/v1/timesheets/{$sheet}/approve", ['note' => 'Thanks'])->assertOk()->assertJsonPath('data.status', 'approved');
        $this->postJson("/api/v1/timesheets/{$sheet}/approve")->assertStatus(409);

        $this->actingInTenant($member, $tenant);
        $this->deleteJson("/api/v1/timesheets/entries/{$entry}")->assertStatus(409); // approved is final
        $this->postJson("/api/v1/timesheets/{$sheet}/recall")->assertStatus(409);
        $actions = collect($this->getJson("/api/v1/timesheets/{$sheet}")->json('data.activity'))->pluck('action')->reverse()->values()->all();
        $this->assertSame(['created', 'submitted', 'recalled', 'submitted', 'rejected', 'submitted', 'approved'], $actions);
    }

    public function test_nobody_approves_their_own_and_empty_weeks_cannot_be_submitted(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $this->actingInTenant($admin, $tenant);

        $entry = $this->log(['date' => '2026-12-14', 'minutes' => 60])->json('data.id');
        $sheet = $this->getJson('/api/v1/timesheets/week')->json('data.id');
        $this->deleteJson("/api/v1/timesheets/entries/{$entry}")->assertOk();
        $this->postJson("/api/v1/timesheets/{$sheet}/submit")->assertStatus(422);

        $this->log(['date' => '2026-12-14', 'minutes' => 60]);
        $this->postJson("/api/v1/timesheets/{$sheet}/submit")->assertOk();
        $this->getJson('/api/v1/timesheets/approvals/pending')->assertJsonCount(0, 'data');
        $this->postJson("/api/v1/timesheets/{$sheet}/approve")->assertForbidden();
    }

    public function test_people_see_only_their_own_timesheets_unless_they_approve(): void
    {
        $tenant = $this->makeTenant();
        $alice = $this->makeMember($tenant, 'member');
        $bob = $this->makeMember($tenant, 'member');
        $approver = $this->makeMember($tenant, 'admin');

        $this->actingInTenant($alice, $tenant);
        $aliceEntry = $this->log(['date' => '2026-12-14', 'minutes' => 60])->json('data.id');
        $aliceSheet = $this->getJson('/api/v1/timesheets/week')->json('data.id');

        $this->actingInTenant($bob, $tenant);
        $this->log(['date' => '2026-12-14', 'minutes' => 30]);
        $this->getJson('/api/v1/timesheets')->assertJsonCount(1, 'data')->assertJsonPath('data.0.userId', $bob->id);
        $this->getJson("/api/v1/timesheets/{$aliceSheet}")->assertNotFound();
        $this->getJson("/api/v1/timesheets/week?userId={$alice->id}")->assertForbidden();
        $this->patchJson("/api/v1/timesheets/entries/{$aliceEntry}", ['minutes' => 1])->assertNotFound();
        $this->postJson("/api/v1/timesheets/{$aliceSheet}/comments", ['body' => 'hi'])->assertNotFound();

        $this->actingInTenant($approver, $tenant);
        $this->getJson('/api/v1/timesheets')->assertJsonCount(2, 'data');
        $this->getJson("/api/v1/timesheets/week?userId={$alice->id}")->assertJsonPath('data.totalMinutes', 60);
        $this->postJson("/api/v1/timesheets/{$aliceSheet}/comments", ['body' => 'Which client?'])->assertCreated()
            ->assertJsonPath('data.activity.0.action', 'comment')->assertJsonPath('data.activity.0.note', 'Which client?');
        // Approvers still only edit their own entries.
        $this->patchJson("/api/v1/timesheets/entries/{$aliceEntry}", ['minutes' => 1])->assertNotFound();

        // Another tenant sees nothing.
        $other = $this->makeTenant('globex');
        $this->actingInTenant($this->makeMember($other), $other);
        $this->getJson('/api/v1/timesheets')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/timesheets/{$aliceSheet}")->assertNotFound();
        $this->log(['date' => '2026-12-14', 'minutes' => 30, 'projectId' => $this->foreignProject($tenant)])->assertStatus(422);
    }

    private function foreignProject($tenant): string
    {
        return Project::withoutGlobalScopes()->forceCreate(['tenant_id' => $tenant->id, 'name' => 'Theirs'])->id;
    }
}
