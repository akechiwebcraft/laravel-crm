<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class HomeDashboardTest extends TestCase
{
    use RefreshDatabase;

    public function test_dashboard_widgets_follow_the_callers_permissions(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $member = $this->makeMember($tenant, 'member');
        $this->actingInTenant($admin, $tenant);

        $project = $this->postJson('/api/v1/projects', ['name' => 'Website', 'status' => 'active'])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/projects', ['name' => 'App'])->assertCreated();
        $this->postJson('/api/v1/tasks', ['title' => 'Ship it', 'assigneeId' => $admin->id, 'dueDate' => now()->toDateString()])->assertCreated();
        $this->postJson('/api/v1/tasks', ['title' => 'Later', 'assigneeId' => $admin->id, 'dueDate' => now()->addDays(3)->toDateString()])->assertCreated();

        $res = $this->getJson('/api/v1/home/dashboard')->assertOk();
        $res->assertJsonPath('data.kpis.activeProjects', 1)
            ->assertJsonPath('data.projects.total', 2)
            ->assertJsonPath('data.recentProjects.1.href', "/projects/{$project}")
            ->assertJsonCount(1, 'data.todaysTasks')
            ->assertJsonPath('data.todaysTasks.0.title', 'Ship it')
            ->assertJsonCount(7, 'data.activity')
            ->assertJsonPath('data.activity.6.day', now()->toDateString());
        $this->assertGreaterThanOrEqual(4, $res->json('data.kpis.activityEvents'));
        $this->assertSame($res->json('data.kpis.activityEvents'), array_sum(array_column($res->json('data.activity'), 'events')));
        $this->assertArrayNotHasKey('metadata', $res->json('data.recentActivity.0'));

        // A member sees only their own activity (none yet), and no approvals.
        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/home/dashboard')->assertOk()
            ->assertJsonPath('data.kpis.activityEvents', 0)
            ->assertJsonPath('data.kpis.pendingApprovals', 0)
            ->assertJsonCount(0, 'data.recentActivity')
            ->assertJsonPath('data.kpis.activeProjects', 1);
    }

    public function test_viewer_without_timesheets_gets_null_sections(): void
    {
        $tenant = $this->makeTenant();
        $user = $this->makeMember($tenant, 'viewer');
        $this->actingInTenant($user, $tenant);

        $this->getJson('/api/v1/home/dashboard')->assertOk()
            ->assertJsonPath('data.timesheet', null)
            ->assertJsonPath('data.kpis.unreadNotifications', 0);
    }

    public function test_requires_sign_in(): void
    {
        $this->getJson('/api/v1/home/dashboard')->assertUnauthorized();
    }
}
