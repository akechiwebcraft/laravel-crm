<?php

namespace Tests\Feature;

use App\Models\Company;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProjectTaskTest extends TestCase
{
    use RefreshDatabase;

    public function test_project_create_makes_creator_owner_and_snapshots_client(): void
    {
        $tenant = $this->makeTenant();
        $user = $this->makeMember($tenant, 'member');
        $client = Company::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Umbrella']);
        $this->actingInTenant($user, $tenant);

        $id = $this->postJson('/api/v1/projects', [
            'name' => 'Website rebuild', 'code' => 'WEB-1', 'clientId' => $client->id, 'status' => 'active',
            'budgetCents' => 1500000, 'startDate' => '2027-01-01', 'dueDate' => '2027-03-31',
        ])->assertCreated()
            ->assertJsonPath('data.clientName', 'Umbrella')
            ->assertJsonPath('data.status', 'active')
            ->json('data.id');

        $this->getJson("/api/v1/projects/{$id}")
            ->assertJsonPath('data.members.0.userId', $user->id)
            ->assertJsonPath('data.members.0.role', 'owner');
    }

    public function test_project_validation(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $this->actingInTenant($this->makeMember($acme), $acme);
        $this->postJson('/api/v1/projects', ['name' => 'A', 'code' => 'SAME'])->assertCreated();
        $this->postJson('/api/v1/projects', ['name' => 'B', 'code' => 'SAME'])->assertStatus(422)->assertJsonPath('errors.0.field', 'code');
        $this->postJson('/api/v1/projects', ['name' => 'C', 'startDate' => '2027-02-01', 'dueDate' => '2027-01-01'])
            ->assertStatus(422)->assertJsonPath('errors.0.field', 'dueDate');
        $this->postJson('/api/v1/projects', ['name' => 'D', 'dueDate' => '2027-01-01'])->assertCreated();

        // The web form sends null for every blank field.
        $id = $this->postJson('/api/v1/projects', [
            'name' => 'Form', 'code' => null, 'clientId' => null, 'progress' => null, 'currency' => null,
            'budgetCents' => null, 'startDate' => null, 'dueDate' => null, 'isInternal' => false, 'description' => null,
        ])->assertCreated()->assertJsonPath('data.progress', 0)->assertJsonPath('data.currency', 'USD')->json('data.id');
        $this->patchJson("/api/v1/projects/{$id}", ['progress' => 40])->assertOk();
        $this->patchJson("/api/v1/projects/{$id}", ['progress' => null, 'name' => 'Form 2'])->assertOk()->assertJsonPath('data.progress', 40);

        // Codes are unique per tenant, not globally.
        $this->actingInTenant($this->makeMember($globex), $globex)
            ->postJson('/api/v1/projects', ['name' => 'G', 'code' => 'SAME'])->assertCreated();
    }

    public function test_members_last_owner_and_foreign_users(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $admin = $this->makeMember($acme, 'admin');
        $colleague = $this->makeMember($acme, 'member');
        $stranger = $this->makeMember($globex, 'member');
        $this->actingInTenant($admin, $acme);
        $id = $this->postJson('/api/v1/projects', ['name' => 'P'])->json('data.id');
        $ownerMemberId = $this->getJson("/api/v1/projects/{$id}")->json('data.members.0.id');

        $this->postJson("/api/v1/projects/{$id}/members", ['userId' => $stranger->id])->assertStatus(422);
        $this->postJson("/api/v1/projects/{$id}/members", ['userId' => $colleague->id, 'role' => 'manager'])
            ->assertCreated()->assertJsonCount(2, 'data');
        $this->postJson("/api/v1/projects/{$id}/members", ['userId' => $colleague->id])->assertStatus(409);

        $this->deleteJson("/api/v1/projects/{$id}/members/{$ownerMemberId}")->assertStatus(409);
        $this->patchJson("/api/v1/projects/{$id}/members/{$ownerMemberId}", ['role' => 'member'])->assertStatus(409);

        // A plain member cannot manage members.
        $this->actingInTenant($colleague, $acme)
            ->postJson("/api/v1/projects/{$id}/members", ['userId' => $admin->id])->assertForbidden();
    }

    public function test_comments_only_author_can_delete(): void
    {
        $tenant = $this->makeTenant();
        $alice = $this->makeMember($tenant, 'member');
        $bob = $this->makeMember($tenant, 'member');
        $this->actingInTenant($alice, $tenant);
        $id = $this->postJson('/api/v1/projects', ['name' => 'P'])->json('data.id');
        $commentId = $this->postJson("/api/v1/projects/{$id}/comments", ['body' => '<b>hi</b>'])
            ->assertCreated()->assertJsonPath('data.authorName', $alice->name)->json('data.id');

        $this->actingInTenant($bob, $tenant)->deleteJson("/api/v1/projects/{$id}/comments/{$commentId}")->assertForbidden();
        $this->actingInTenant($alice, $tenant)->deleteJson("/api/v1/projects/{$id}/comments/{$commentId}")->assertOk();

        // Audit rows name the user of *that* request, not an earlier one
        // (controllers are cached across requests).
        $this->assertDatabaseHas('audit_logs', ['entity_id' => $commentId, 'action' => 'DELETE', 'user_id' => $alice->id]);
    }

    public function test_task_numbers_board_move_and_completion(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $user = $this->makeMember($acme, 'member');
        $this->actingInTenant($user, $acme);
        $projectId = $this->postJson('/api/v1/projects', ['name' => 'P'])->json('data.id');

        $a = $this->postJson('/api/v1/tasks', ['title' => 'A', 'projectId' => $projectId, 'assigneeId' => $user->id, 'priority' => 'high'])
            ->assertCreated()->assertJsonPath('data.key', 'TASK-1')->assertJsonPath('data.status', 'todo')
            ->assertJsonPath('data.assigneeName', $user->name)->json('data.id');
        $b = $this->postJson('/api/v1/tasks', ['title' => 'B', 'projectId' => $projectId])->assertJsonPath('data.key', 'TASK-2')->json('data.id');
        $c = $this->postJson('/api/v1/tasks', ['title' => 'C'])->json('data.id');

        // Another tenant numbers from 1 independently.
        $this->actingInTenant($this->makeMember($globex), $globex)
            ->postJson('/api/v1/tasks', ['title' => 'G'])->assertJsonPath('data.key', 'TASK-1');
        $this->actingInTenant($user, $acme);

        // Put C at the top of "todo".
        $this->postJson("/api/v1/tasks/{$c}/move", ['status' => 'todo', 'position' => 0])->assertOk();
        $todo = collect($this->getJson('/api/v1/tasks/board')->json('data'))->firstWhere('key', 'todo');
        $this->assertSame(['C', 'A', 'B'], collect($todo['tasks'])->pluck('title')->all());
        $this->assertSame([0, 1, 2], collect($todo['tasks'])->pluck('position')->all());

        $this->postJson("/api/v1/tasks/{$a}/move", ['status' => 'done'])->assertOk()->assertJsonPath('data.status', 'done');
        $this->assertNotNull($this->getJson("/api/v1/tasks/{$a}")->json('data.completedAt'));
        $this->postJson("/api/v1/tasks/{$a}/move", ['status' => 'review'])->assertJsonPath('data.completedAt', null);
        $this->postJson("/api/v1/tasks/{$a}/move", ['status' => 'nowhere'])->assertStatus(422);

        $this->getJson("/api/v1/projects/{$projectId}")->assertJsonPath('data.taskCount', 2);
        $this->getJson('/api/v1/tasks/board?assigneeId=me')->assertOk();
        $this->assertSame(1, collect($this->getJson('/api/v1/tasks/board?assigneeId=me')->json('data'))->sum('total'));
        $this->assertSame(2, collect($this->getJson("/api/v1/tasks/board?projectId={$projectId}")->json('data'))->sum('total'));
        $this->getJson('/api/v1/tasks?priority=high')->assertJsonCount(1, 'data');
        $this->assertNotNull($b);
    }

    public function test_task_checklist_comments_and_permissions(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $member = $this->makeMember($acme, 'member');
        $this->actingInTenant($member, $acme);
        $id = $this->postJson('/api/v1/tasks', ['title' => 'T'])->json('data.id');

        $itemId = $this->postJson("/api/v1/tasks/{$id}/checklist", ['text' => 'Step 1'])->assertCreated()->json('data.id');
        $this->patchJson("/api/v1/tasks/{$id}/checklist/{$itemId}", ['done' => true])->assertJsonPath('data.done', true);
        $this->postJson("/api/v1/tasks/{$id}/comments", ['body' => 'Looks good'])->assertCreated();
        $this->getJson("/api/v1/tasks/{$id}")
            ->assertJsonPath('data.checklist.0.done', true)
            ->assertJsonPath('data.commentCount', 1);

        // Member role has no task.delete.
        $this->deleteJson("/api/v1/tasks/{$id}")->assertForbidden();

        $foreignProject = null;
        $this->actingInTenant($this->makeMember($globex), $globex);
        $foreignProject = $this->postJson('/api/v1/projects', ['name' => 'Theirs'])->json('data.id');
        $this->getJson("/api/v1/tasks/{$id}")->assertNotFound();
        $this->patchJson("/api/v1/tasks/{$id}/checklist/{$itemId}", ['done' => false])->assertNotFound();

        $this->actingInTenant($member, $acme)
            ->postJson('/api/v1/tasks', ['title' => 'X', 'projectId' => $foreignProject])
            ->assertStatus(422)->assertJsonPath('errors.0.field', 'projectId');
    }
}
