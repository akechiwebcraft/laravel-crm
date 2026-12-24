<?php

namespace Tests\Feature;

use App\Models\Tenant;
use App\Models\User;
use App\Models\UserPermissionOverride;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class HrTest extends TestCase
{
    use RefreshDatabase;

    private function department(string $name): string
    {
        return $this->postJson('/api/v1/hr/departments', ['name' => $name])->assertCreated()->json('data.id');
    }

    private function employee(array $data): string
    {
        return $this->postJson('/api/v1/hr/employees', $data)->assertCreated()->json('data.id');
    }

    private function timelineActions(string $id): array
    {
        return collect($this->getJson("/api/v1/hr/employees/{$id}/timeline")->assertOk()->json('data'))->pluck('action')->all();
    }

    public function test_create_composes_name_normalises_enums_and_skills_and_writes_timeline(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $eng = $this->department('Engineering');

        $id = $this->postJson('/api/v1/hr/employees', [
            'firstName' => 'Ada', 'lastName' => 'Lovelace', 'email' => 'ada@example.test', 'title' => 'Engineer',
            'departmentId' => $eng, 'status' => 'on-leave', 'employmentType' => 'part time', 'allocationPct' => 60,
            'skills' => ['PHP', ' php ', ['name' => 'React', 'level' => 5]], 'joinedAt' => '2025-04-01',
        ])->assertCreated()
            ->assertJsonPath('data.name', 'Ada Lovelace')
            ->assertJsonPath('data.status', 'on_leave')
            ->assertJsonPath('data.employmentType', 'part_time')
            ->assertJsonPath('data.departmentName', 'Engineering')
            ->assertJsonPath('data.availabilityPct', 40)
            ->assertJsonPath('data.skills', [['name' => 'PHP', 'level' => 3], ['name' => 'React', 'level' => 5]])
            ->json('data.id');

        $this->getJson("/api/v1/hr/employees/{$id}/timeline")
            ->assertJsonPath('data.0.action', 'joined')
            ->assertJsonPath('data.0.title', 'Joined as Engineer')
            ->assertJsonPath('data.0.date', '2025-04-01');

        // Bare names keep existing levels; new names default to 3.
        $this->patchJson("/api/v1/hr/employees/{$id}", ['skills' => ['react', 'Docker']])
            ->assertJsonPath('data.skills', [['name' => 'Docker', 'level' => 3], ['name' => 'react', 'level' => 5]]);

        $this->postJson('/api/v1/hr/employees', ['title' => 'Nameless'])->assertStatus(422)->assertJsonPath('errors.0.field', 'name');
        $this->postJson('/api/v1/hr/employees', ['name' => 'Bad', 'status' => 'retired'])->assertStatus(422);
        $this->postJson('/api/v1/hr/employees', ['name' => 'Bad', 'skills' => [['name' => 'X', 'level' => 9]]])->assertStatus(422);
    }

    public function test_updates_write_timeline_and_rating_is_not_editable(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $eng = $this->department('Engineering');
        $ops = $this->department('Operations');
        $id = $this->employee(['name' => 'Grace Hopper', 'title' => 'Engineer', 'departmentId' => $eng]);

        $this->patchJson("/api/v1/hr/employees/{$id}", ['title' => 'Staff Engineer', 'departmentId' => $ops, 'status' => 'notice', 'rating' => 5])
            ->assertOk()->assertJsonPath('data.rating', null)->assertJsonPath('data.departmentName', 'Operations');
        // A no-op save writes nothing.
        $this->patchJson("/api/v1/hr/employees/{$id}", ['title' => 'Staff Engineer'])->assertOk();

        $actions = $this->timelineActions($id);
        sort($actions);
        $this->assertSame(['department_change', 'joined', 'role_change', 'status_change'], $actions);
    }

    public function test_manager_links_cycles_rename_and_removal(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $ceo = $this->employee(['name' => 'Chief']);
        $vp = $this->employee(['name' => 'Veep', 'managerId' => $ceo]);
        $dev = $this->employee(['name' => 'Dev', 'managerId' => $vp]);

        $this->getJson("/api/v1/hr/employees/{$vp}")
            ->assertJsonPath('data.managerName', 'Chief')
            ->assertJsonPath('data.manager.id', $ceo)
            ->assertJsonPath('data.reports.0.id', $dev);

        $this->patchJson("/api/v1/hr/employees/{$ceo}", ['managerId' => $ceo])->assertStatus(422)->assertJsonPath('errors.0.field', 'managerId');
        $this->patchJson("/api/v1/hr/employees/{$ceo}", ['managerId' => $dev])->assertStatus(422)
            ->assertJsonPath('errors.0.message', 'That would create a reporting loop.');

        $this->patchJson("/api/v1/hr/employees/{$ceo}", ['name' => 'Chief Exec'])->assertOk();
        $this->getJson("/api/v1/hr/employees/{$vp}")->assertJsonPath('data.managerName', 'Chief Exec');
        $this->getJson('/api/v1/hr/employees?managerId=none')->assertJsonCount(1, 'data');

        $this->deleteJson("/api/v1/hr/employees/{$vp}")->assertOk()->assertJsonPath('data.releasedReports', 1);
        $this->getJson("/api/v1/hr/employees/{$dev}")->assertJsonPath('data.managerId', null)->assertJsonPath('data.managerName', null);
        $this->assertContains('manager_change', $this->timelineActions($dev));
        $this->getJson("/api/v1/hr/employees/{$vp}")->assertNotFound();
        // A removed employee cannot be picked as a manager.
        $this->patchJson("/api/v1/hr/employees/{$dev}", ['managerId' => $vp])->assertStatus(422);
    }

    public function test_departments_catalog(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $eng = $this->department('Engineering');
        $this->postJson('/api/v1/hr/departments', ['name' => 'engineering'])->assertStatus(422);
        $id = $this->employee(['name' => 'Ada', 'departmentId' => $eng]);

        $this->getJson('/api/v1/hr/departments')->assertJsonPath('data.0.employeeCount', 1);
        $this->deleteJson("/api/v1/hr/departments/{$eng}")->assertStatus(409);

        $this->patchJson("/api/v1/hr/departments/{$eng}", ['name' => 'Platform'])->assertOk();
        $this->getJson("/api/v1/hr/employees/{$id}")->assertJsonPath('data.departmentName', 'Platform');

        // Once the only employee is removed, the department can go.
        $this->deleteJson("/api/v1/hr/employees/{$id}")->assertOk();
        $this->getJson('/api/v1/hr/departments')->assertJsonPath('data.0.employeeCount', 0);
        $this->deleteJson("/api/v1/hr/departments/{$eng}")->assertOk();
    }

    public function test_uniqueness_tenant_isolation_and_filters(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $outsider = $this->makeMember($globex);
        $acmeUser = $this->makeMember($acme, 'member');
        $this->actingInTenant($this->makeMember($acme), $acme);
        $eng = $this->department('Engineering');

        $ada = $this->employee(['name' => 'Ada', 'email' => 'ada@x.test', 'userId' => $acmeUser->id, 'departmentId' => $eng, 'skills' => ['Go']]);
        $this->employee(['name' => 'Bob', 'status' => 'inactive', 'skills' => ['go', 'Rust']]);
        $this->postJson('/api/v1/hr/employees', ['name' => 'Dup', 'email' => 'ada@x.test'])->assertStatus(422);
        $this->postJson('/api/v1/hr/employees', ['name' => 'Dup', 'userId' => $acmeUser->id])->assertStatus(422);
        $this->postJson('/api/v1/hr/employees', ['name' => 'Spy', 'userId' => $outsider->id])->assertStatus(422);

        $this->getJson('/api/v1/hr/employees?skill=GO')->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/hr/employees?skill=rust')->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/hr/employees?departmentId={$eng}")->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/hr/employees?status=inactive')->assertJsonPath('data.0.name', 'Bob');
        $this->getJson('/api/v1/hr/employees?search=ADA')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/hr/employees/skills')->assertJsonPath('data', ['Go', 'Rust']);

        // A removed employee's email and login can be reused.
        $this->deleteJson("/api/v1/hr/employees/{$ada}")->assertOk();
        $this->employee(['name' => 'Ada Again', 'email' => 'ada@x.test', 'userId' => $acmeUser->id]);

        $this->actingInTenant($outsider, $globex);
        $this->getJson('/api/v1/hr/employees')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/hr/employees/{$ada}")->assertNotFound();
        $this->postJson('/api/v1/hr/employees', ['name' => 'X', 'departmentId' => $eng])->assertStatus(422);
    }

    public function test_reviews_are_private_and_set_the_rating(): void
    {
        $tenant = $this->makeTenant();
        $hr = $this->makeMember($tenant, 'admin');
        $member = $this->makeMember($tenant, 'member');
        $this->actingInTenant($hr, $tenant);
        $id = $this->employee(['name' => 'Ada']);
        $own = $this->employee(['name' => 'HR Person', 'userId' => $hr->id]);

        $this->postJson("/api/v1/hr/employees/{$id}/reviews", ['period' => 'H1 2026', 'rating' => 4.5, 'goalsMet' => 90])->assertCreated();
        $this->postJson("/api/v1/hr/employees/{$id}/reviews", ['period' => 'H2 2026', 'rating' => 3.7])->assertStatus(422);
        $this->postJson("/api/v1/hr/employees/{$own}/reviews", ['period' => 'H1 2026', 'rating' => 5])->assertStatus(422);
        $this->getJson("/api/v1/hr/employees/{$id}")->assertJsonPath('data.rating', 4.5);
        $this->assertContains('review', $this->timelineActions($id));

        $this->actingInTenant($member, $tenant);
        $this->getJson("/api/v1/hr/employees/{$id}")->assertOk();
        $this->getJson("/api/v1/hr/employees/{$id}/reviews")->assertForbidden();
        $this->postJson("/api/v1/hr/employees/{$id}/reviews", ['period' => 'X', 'rating' => 1])->assertForbidden();
        $this->postJson('/api/v1/hr/employees', ['name' => 'Nope'])->assertForbidden();
        $this->patchJson("/api/v1/hr/employees/{$id}", ['title' => 'Nope'])->assertForbidden();
    }

    public function test_feedback_author_rules(): void
    {
        $tenant = $this->makeTenant();
        $alice = $this->makeMember($tenant, 'member');
        $bob = $this->makeMember($tenant, 'member');
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $target = $this->employee(['name' => 'Target']);
        $aliceProfile = $this->employee(['name' => 'Alice', 'userId' => $alice->id]);

        $this->actingInTenant($alice, $tenant);
        $feedbackId = $this->postJson("/api/v1/hr/employees/{$target}/feedback", ['type' => 'praise', 'body' => 'Great demo'])
            ->assertCreated()->assertJsonPath('data.authorName', $alice->name)->json('data.id');
        $this->postJson("/api/v1/hr/employees/{$aliceProfile}/feedback", ['body' => 'I am great'])->assertStatus(422);
        $this->getJson("/api/v1/hr/employees/{$target}/feedback")->assertJsonCount(1, 'data');

        $this->actingInTenant($bob, $tenant)->deleteJson("/api/v1/hr/employees/{$target}/feedback/{$feedbackId}")->assertForbidden();
        $this->actingInTenant($alice, $tenant)->deleteJson("/api/v1/hr/employees/{$target}/feedback/{$feedbackId}")->assertOk();
    }

    public function test_projects_come_from_real_membership(): void
    {
        $tenant = $this->makeTenant();
        $dev = $this->makeMember($tenant, 'member');
        $owner = $this->makeMember($tenant);
        $this->actingInTenant($owner, $tenant);
        $projectId = $this->postJson('/api/v1/projects', ['name' => 'Website', 'status' => 'active'])->json('data.id');
        $this->postJson("/api/v1/projects/{$projectId}/members", ['userId' => $dev->id, 'role' => 'manager'])->assertCreated();
        $linked = $this->employee(['name' => 'Dev', 'userId' => $dev->id]);
        $unlinked = $this->employee(['name' => 'Contractor']);

        $this->getJson("/api/v1/hr/employees/{$linked}/projects")
            ->assertJsonPath('meta.linked', true)
            ->assertJsonPath('data.0.name', 'Website')
            ->assertJsonPath('data.0.role', 'manager');
        $this->getJson("/api/v1/hr/employees/{$unlinked}/projects")->assertJsonPath('meta.linked', false)->assertJsonCount(0, 'data');

        // employee.read alone is not enough to see project names.
        $this->denyFor($dev, $tenant, 'project.read');
        $this->actingInTenant($dev, $tenant)->getJson("/api/v1/hr/employees/{$linked}/projects")->assertForbidden();
    }

    public function test_bulk_actions_report_per_item_and_recheck_delete(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $hr = $this->makeMember($acme, 'admin');
        $this->actingInTenant($this->makeMember($globex), $globex);
        $foreign = $this->employee(['name' => 'Foreign']);

        $this->actingInTenant($hr, $acme);
        $ops = $this->department('Operations');
        $a = $this->employee(['name' => 'Alpha']);
        $b = $this->employee(['name' => 'Bravo', 'managerId' => $a]);

        $this->postJson('/api/v1/hr/employees/bulk', ['action' => 'change-status', 'ids' => [$a, $b, $foreign], 'params' => ['status' => 'on leave']])
            ->assertOk()
            ->assertJsonPath('data.succeeded', 2)
            ->assertJsonPath('data.failed', 1)
            ->assertJsonPath('data.errors.0.id', $foreign);
        $this->getJson('/api/v1/hr/employees?status=on_leave')->assertJsonCount(2, 'data');

        $this->postJson('/api/v1/hr/employees/bulk', ['action' => 'change-department', 'ids' => [$a, $b], 'params' => ['departmentId' => $ops]])
            ->assertJsonPath('data.succeeded', 2);
        // Alpha → Bravo would be a loop (Bravo reports to Alpha); Bravo → Bravo is self.
        $this->postJson('/api/v1/hr/employees/bulk', ['action' => 'set-manager', 'ids' => [$a, $b], 'params' => ['managerId' => $b]])
            ->assertJsonPath('data.succeeded', 0)->assertJsonPath('data.failed', 2);
        $this->postJson('/api/v1/hr/employees/bulk', ['action' => 'change-status', 'ids' => [$a], 'params' => ['status' => 'fired']])->assertStatus(422);
        $this->postJson('/api/v1/hr/employees/bulk', ['action' => 'promote', 'ids' => [$a]])->assertStatus(422);

        $this->denyFor($hr, $acme, 'employee.delete');
        $this->actingInTenant($hr, $acme)
            ->postJson('/api/v1/hr/employees/bulk', ['action' => 'delete', 'ids' => [$a]])->assertForbidden();

        $member = $this->makeMember($acme, 'member');
        $this->actingInTenant($member, $acme)
            ->postJson('/api/v1/hr/employees/bulk', ['action' => 'change-status', 'ids' => [$a], 'params' => ['status' => 'active']])
            ->assertForbidden();
    }

    private function denyFor(User $user, Tenant $tenant, string $permission): void
    {
        UserPermissionOverride::query()->forceCreate([
            'tenant_id' => $tenant->id,
            'user_id' => $user->id,
            'permission_key' => $permission,
            'effect' => 'DENY',
        ]);
    }
}
