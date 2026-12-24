<?php

namespace Tests\Feature;

use App\Models\KbArticle;
use App\Models\Lead;
use App\Models\Plan;
use App\Models\ProjectRequest;
use App\Models\Sprint;
use App\Models\Task;
use App\Models\Tenant;
use App\Tenancy\CurrentTenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The endpoints added so the original Node CRM's UI can run on this API:
 * project requests, sprints and the extra task filters, the whole-week
 * timesheet save, timesheet entries by date, blank notes with an order,
 * sign-in by workspace id, and the public marketing routes.
 */
class NodeUiCompatTest extends TestCase
{
    use RefreshDatabase;

    /** Runs $fn with tenant scoping pointed at $tenant (for seeding rows directly). */
    private function inTenant(Tenant $tenant, callable $fn): mixed
    {
        $current = app(CurrentTenant::class);
        $previous = $current->get();
        $current->set($tenant);
        try {
            return $fn();
        } finally {
            $current->set($previous);
        }
    }

    public function test_project_requests_list_filters_and_pending(): void
    {
        $tenant = $this->makeTenant();
        $other = $this->makeTenant('other');
        $this->inTenant($tenant, function () {
            ProjectRequest::create(['title' => 'New website', 'status' => 'SUBMITTED', 'budget_cents' => 1250000, 'requested_by' => 'Ada']);
            ProjectRequest::create(['title' => 'CRM rollout', 'status' => 'IN_REVIEW']);
            ProjectRequest::create(['title' => 'Old idea', 'status' => 'REJECTED']);
        });
        $this->inTenant($other, fn () => ProjectRequest::create(['title' => 'Elsewhere', 'status' => 'SUBMITTED']));

        $this->actingInTenant($this->makeMember($tenant, 'admin'), $tenant);
        $this->getJson('/api/v1/projects/requests')->assertOk()
            ->assertJsonPath('meta.pagination.totalItems', 3);
        $this->getJson('/api/v1/projects/requests?status=in-review')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.status', 'in_review');
        $this->getJson('/api/v1/projects/requests?search=website')->assertOk()
            ->assertJsonPath('data.0.budgetCents', 1250000);
        $this->getJson('/api/v1/projects/requests/pending')->assertOk()
            ->assertJsonCount(2, 'data')->assertJsonPath('data.0.title', 'New website');

        // project.request is not part of the member role.
        $this->actingInTenant($this->makeMember($tenant, 'member'), $tenant);
        $this->getJson('/api/v1/projects/requests')->assertForbidden();
    }

    public function test_sprints_and_backlog_scope_and_task_filters(): void
    {
        $tenant = $this->makeTenant();
        $owner = $this->makeMember($tenant);
        $this->actingInTenant($owner, $tenant);
        $sprint = $this->inTenant($tenant, fn () => Sprint::create(['name' => 'Sprint 1', 'status' => 'ACTIVE', 'start_date' => '2026-12-01']));

        $inSprint = $this->postJson('/api/v1/tasks', ['title' => 'In sprint', 'labels' => ['ui']])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/tasks', ['title' => 'Late', 'dueDate' => now()->subDays(2)->toDateString(), 'labels' => ['api']])->assertCreated();
        $this->postJson('/api/v1/tasks', ['title' => 'Today', 'dueDate' => now()->toDateString()])->assertCreated();
        $this->inTenant($tenant, fn () => Task::whereKey($inSprint)->update(['sprint_id' => $sprint->id]));

        $this->getJson('/api/v1/tasks/sprints')->assertOk()
            ->assertJsonPath('data.0.name', 'Sprint 1')->assertJsonPath('data.0.status', 'active');
        $this->getJson('/api/v1/tasks?scope=backlog')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson("/api/v1/tasks?sprintId={$sprint->id}")->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.sprintId', $sprint->id);
        $this->getJson('/api/v1/tasks?labels=api,nope')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Late');
        $this->getJson('/api/v1/tasks?overdue=1')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Late');
        $today = now()->toDateString();
        $this->getJson("/api/v1/tasks?dueAfter={$today}&dueBefore={$today}")->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.title', 'Today');
    }

    public function test_save_week_replaces_entries_submits_and_respects_the_lock(): void
    {
        $tenant = $this->makeTenant();
        $user = $this->makeMember($tenant, 'member');
        $this->actingInTenant($user, $tenant);
        $week = ['periodStart' => '2026-06-22', 'periodEnd' => '2026-06-28'];

        $this->putJson('/api/v1/timesheets/week', $week + ['entries' => [
            ['date' => '2026-06-22', 'hours' => 7.5, 'taskName' => 'Build the thing'],
            ['date' => '2026-06-23', 'hours' => 8],
            ['date' => '2026-06-24', 'hours' => 0],
        ]])->assertOk()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.totalMinutes', 930);

        // Saving again replaces the week, and can submit it.
        $id = $this->putJson('/api/v1/timesheets/week', $week + ['status' => 'submitted', 'entries' => [
            ['date' => '2026-06-22', 'hours' => 4],
        ]])->assertOk()
            ->assertJsonPath('data.status', 'submitted')
            ->assertJsonPath('data.totalMinutes', 240)
            ->json('data.id');

        $this->getJson('/api/v1/timesheets/entries?from=2026-06-01&to=2026-06-30')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.minutes', 240);
        $this->getJson('/api/v1/timesheets/entries?from=2026-06-01&to=2026-06-30&status=approved')->assertOk()
            ->assertJsonCount(0, 'data');

        // Over 24 hours on one day, or submitting nothing, is refused.
        $this->putJson('/api/v1/timesheets/week', $week + ['entries' => [
            ['date' => '2026-06-22', 'hours' => 20], ['date' => '2026-06-22', 'hours' => 5],
        ]])->assertUnprocessable();
        $this->putJson('/api/v1/timesheets/week', $week + ['status' => 'submitted', 'entries' => []])->assertUnprocessable();

        // Approved weeks are locked.
        $this->actingInTenant($this->makeMember($tenant, 'admin'), $tenant);
        $this->postJson("/api/v1/timesheets/{$id}/approve")->assertOk();
        $this->actingInTenant($user, $tenant);
        $this->putJson('/api/v1/timesheets/week', $week + ['entries' => []])->assertConflict();
    }

    public function test_notes_can_start_blank_and_take_an_order(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant, 'member'), $tenant);

        $id = $this->postJson('/api/v1/notes', [])->assertCreated()
            ->assertJsonPath('data.text', '')
            ->assertJsonPath('data.status', 'not_started')
            ->json('data.id');
        $this->assertNotNull($this->getJson('/api/v1/notes')->json('data.0.createdAt'));
        $this->patchJson("/api/v1/notes/{$id}", ['order' => 5, 'status' => 'in_progress', 'text' => ''])->assertOk()
            ->assertJsonPath('data.position', 5)
            ->assertJsonPath('data.status', 'in_progress')
            ->assertJsonPath('data.text', '');
    }

    public function test_sign_in_accepts_the_workspace_id(): void
    {
        $tenant = $this->makeTenant();
        $this->makeMember($tenant, 'owner', ['email' => 'owner@example.test', 'password' => 'Secret-pass-123']);

        $this->postJson('/api/v1/auth/login', ['tenant' => $tenant->id, 'email' => 'owner@example.test', 'password' => 'Secret-pass-123'])
            ->assertOk()->assertJsonPath('data.tenant.slug', 'acme');
        $this->postJson('/api/v1/auth/login', ['tenant' => 'acme', 'email' => 'owner@example.test', 'password' => 'Secret-pass-123'])
            ->assertOk();
    }

    public function test_public_marketing_routes(): void
    {
        $tenant = $this->makeTenant();
        $other = $this->makeTenant('other');
        config(['services.marketing.tenant' => 'acme']);

        Plan::create(['code' => 'pro', 'name' => 'Pro', 'price_cents' => 2900, 'features' => ['A', 'B'], 'sort_order' => 2]);
        Plan::create(['code' => 'free', 'name' => 'Free', 'sort_order' => 1]);
        Plan::create(['code' => 'secret', 'name' => 'Secret', 'is_public' => false]);
        $this->inTenant($tenant, function () {
            KbArticle::create(['title' => 'Hello', 'slug' => 'hello', 'body' => 'Hi', 'status' => 'PUBLISHED'])->forceFill(['published_at' => now()])->save();
            KbArticle::create(['title' => 'Draft', 'slug' => 'draft', 'body' => 'x']);
        });
        $this->inTenant($other, fn () => KbArticle::create(['title' => 'Theirs', 'slug' => 'theirs', 'body' => 'x', 'status' => 'PUBLISHED']));

        $this->getJson('/api/v1/public/plans')->assertOk()
            ->assertJsonCount(2, 'data')->assertJsonPath('data.0.code', 'free')->assertJsonPath('data.1.features', ['A', 'B']);
        $this->getJson('/api/v1/public/kb/articles')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'hello');
        $this->getJson('/api/v1/public/kb/articles/hello')->assertOk()->assertJsonPath('data.title', 'Hello');
        $this->getJson('/api/v1/public/kb/articles/draft')->assertNotFound();
        $this->getJson('/api/v1/public/kb/articles/theirs')->assertNotFound();

        $this->postJson('/api/v1/public/leads', ['name' => 'Ada Lovelace', 'email' => 'Ada@Example.com', 'message' => 'Need 500 seats.'])
            ->assertCreated();
        $lead = $this->inTenant($tenant, fn () => Lead::where('email', 'ada@example.com')->first());
        $this->assertNotNull($lead);
        $this->assertSame('web', $lead->source);
        $this->assertDatabaseHas('crm_activities', ['related_id' => $lead->id, 'subject' => 'Website enquiry', 'tenant_id' => $tenant->id]);
        $this->postJson('/api/v1/public/leads', ['name' => 'A', 'email' => 'nope'])->assertUnprocessable();

        // Without a marketing workspace: no articles, and the form is refused.
        config(['services.marketing.tenant' => null]);
        $this->getJson('/api/v1/public/kb/articles')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/v1/public/leads', ['name' => 'Ada', 'email' => 'ada@example.com'])->assertStatus(503);
    }
}
