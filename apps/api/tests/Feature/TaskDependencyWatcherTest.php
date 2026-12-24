<?php

namespace Tests\Feature;

use App\Models\Notification;
use App\Models\Task;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TaskDependencyWatcherTest extends TestCase
{
    use RefreshDatabase;

    private function task(string $title, array $extra = []): string
    {
        return $this->postJson('/api/v1/tasks', ['title' => $title] + $extra)->assertCreated()->json('data.id');
    }

    public function test_dependencies_block_reject_loops_and_unblock_when_done(): void
    {
        $tenant = $this->makeTenant();
        $lead = $this->makeMember($tenant, 'admin');
        $dev = $this->makeMember($tenant, 'member');
        $this->actingInTenant($lead, $tenant);

        $design = $this->task('Design');
        $api = $this->task('API');
        $ship = $this->task('Ship', ['assigneeId' => $dev->id]);

        // Ship waits on API and Design; API waits on Design.
        $this->postJson("/api/v1/tasks/{$ship}/dependencies", ['blockedById' => $api])->assertCreated()
            ->assertJsonPath('data.blocked', true)->assertJsonPath('data.blockedBy.0.id', $api);
        $this->postJson("/api/v1/tasks/{$ship}/dependencies", ['blockedById' => $design])->assertCreated();
        $this->postJson("/api/v1/tasks/{$api}/dependencies", ['blockedById' => $design])->assertCreated()
            ->assertJsonPath('data.blocking.0.id', $ship);

        // Refused: itself, a repeat, a loop (direct and through a chain), another workspace's task.
        $this->postJson("/api/v1/tasks/{$ship}/dependencies", ['blockedById' => $ship])->assertUnprocessable();
        $this->postJson("/api/v1/tasks/{$ship}/dependencies", ['blockedById' => $api])->assertUnprocessable();
        $this->postJson("/api/v1/tasks/{$design}/dependencies", ['blockedById' => $ship])->assertUnprocessable()
            ->assertJsonPath('errors.0.field', 'blockedById');
        $other = $this->makeTenant('globex');
        $foreign = (new Task)->forceFill(['tenant_id' => $other->id, 'title' => 'Theirs', 'number' => 1]);
        $this->postJson("/api/v1/tasks/{$ship}/dependencies", ['blockedById' => $foreign->id])->assertUnprocessable();

        $this->getJson('/api/v1/tasks?blocked=1')->assertJsonCount(2, 'data');
        $board = collect($this->getJson('/api/v1/tasks/board')->json('data'))->flatMap(fn ($c) => $c['tasks'])->keyBy('id');
        $this->assertTrue($board[$ship]['blocked']);
        $this->assertFalse($board[$design]['blocked']);

        // Design done: Ship still waits on API, so its assignee hears nothing yet.
        $this->postJson("/api/v1/tasks/{$design}/move", ['status' => 'done'])->assertOk();
        $this->assertSame(0, Notification::where('user_id', $dev->id)->where('title', 'like', 'Unblocked%')->count());
        $this->postJson("/api/v1/tasks/{$api}/move", ['status' => 'done'])->assertOk();
        $this->assertSame(1, Notification::where('user_id', $dev->id)->where('title', 'like', 'Unblocked: %Ship')->count());
        $this->getJson("/api/v1/tasks/{$ship}")->assertJsonPath('data.blocked', false);

        // Removing a link; a deleted blocker stops counting.
        $this->deleteJson("/api/v1/tasks/{$ship}/dependencies/{$api}")->assertOk()->assertJsonCount(1, 'data.blockedBy');
        $this->deleteJson("/api/v1/tasks/{$ship}/dependencies/{$api}")->assertNotFound();
        $this->assertDatabaseHas('audit_logs', ['entity' => 'task.dependency', 'action' => 'CREATE']);

        // A viewer reads tasks but cannot link them.
        $viewer = $this->makeMember($tenant, 'viewer');
        $this->actingInTenant($viewer, $tenant);
        $this->postJson("/api/v1/tasks/{$api}/dependencies", ['blockedById' => $design])->assertForbidden();
    }

    public function test_watchers_follow_and_hear_about_comments_and_completion(): void
    {
        $tenant = $this->makeTenant();
        $owner = $this->makeMember($tenant, 'admin');
        $dev = $this->makeMember($tenant, 'member');
        $fan = $this->makeMember($tenant, 'member');
        $this->actingInTenant($owner, $tenant);

        // Creator and assignee watch automatically.
        $id = $this->task('Fix login', ['assigneeId' => $dev->id]);
        $watchers = collect($this->getJson("/api/v1/tasks/{$id}")->assertJsonPath('data.watching', true)->json('data.watchers'))->pluck('id');
        $this->assertEqualsCanonicalizing([$owner->id, $dev->id], $watchers->all());

        // Someone else opts in, sees it under "watching", and gets told about comments.
        $this->actingInTenant($fan, $tenant);
        $this->postJson("/api/v1/tasks/{$id}/watch")->assertOk()->assertJsonPath('data.watching', true);
        $this->postJson("/api/v1/tasks/{$id}/watch")->assertOk(); // idempotent
        $this->getJson('/api/v1/tasks?watching=me')->assertJsonCount(1, 'data');

        $this->actingInTenant($dev, $tenant);
        $this->postJson("/api/v1/tasks/{$id}/comments", ['body' => 'Root cause found'])->assertCreated();
        $this->assertSame(1, Notification::where('user_id', $fan->id)->where('title', 'like', 'New comment%')->count());
        $this->assertSame(1, Notification::where('user_id', $owner->id)->where('title', 'like', 'New comment%')->count());
        $this->assertSame(0, Notification::where('user_id', $dev->id)->where('title', 'like', 'New comment%')->count()); // not the author

        $this->postJson("/api/v1/tasks/{$id}/move", ['status' => 'done'])->assertOk();
        $this->assertSame(1, Notification::where('user_id', $fan->id)->where('title', 'like', 'Done:%')->count());
        $this->assertSame("/tasks?task={$id}", Notification::where('user_id', $fan->id)->where('title', 'like', 'Done:%')->value('link'));

        // Unwatching stops it.
        $this->actingInTenant($fan, $tenant);
        $this->deleteJson("/api/v1/tasks/{$id}/watch")->assertOk()->assertJsonPath('data.watching', false);
        $this->actingInTenant($dev, $tenant);
        $this->postJson("/api/v1/tasks/{$id}/comments", ['body' => 'Deployed'])->assertCreated();
        $this->assertSame(1, Notification::where('user_id', $fan->id)->where('title', 'like', 'New comment%')->count());
    }
}
