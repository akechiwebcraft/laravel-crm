<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class NotificationNoteKbTest extends TestCase
{
    use RefreshDatabase;

    public function test_events_notify_the_right_people_and_respect_mutes(): void
    {
        $tenant = $this->makeTenant();
        $member = $this->makeMember($tenant, 'member');
        $agent = $this->makeMember($tenant, 'admin');

        $this->actingInTenant($member, $tenant);
        $ticket = $this->postJson('/api/v1/help/tickets', ['subject' => 'VPN broken', 'body' => 'Cannot connect'])->assertCreated()->json('data.id');

        $this->actingInTenant($agent, $tenant);
        $this->patchJson("/api/v1/help/tickets/{$ticket}", ['assigneeId' => $agent->id])->assertOk(); // self-assign: no notification
        $this->postJson("/api/v1/help/tickets/{$ticket}/comments", ['body' => 'Restart the client', 'internal' => false])->assertCreated();
        $this->postJson("/api/v1/help/tickets/{$ticket}/comments", ['body' => 'Probably user error', 'internal' => true])->assertCreated();
        $task = $this->postJson('/api/v1/tasks', ['title' => 'Write VPN guide', 'assigneeId' => $member->id])->assertCreated();
        $this->getJson('/api/v1/notifications')->assertOk()->assertJsonCount(0, 'data');

        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/notifications/unread-count')->assertJsonPath('data.count', 2);
        $items = $this->getJson('/api/v1/notifications')->assertOk()->json('data');
        $this->assertSame(['task', 'ticket'], array_column($items, 'category'));
        $this->assertStringContainsString('New reply on TCK-', $items[1]['title']);
        $this->assertSame($agent->name, $items[1]['actorName']);
        $this->assertStringNotContainsString('user error', json_encode($items)); // internal notes stay internal

        $this->postJson("/api/v1/notifications/{$items[0]['id']}/read")->assertOk();
        $this->getJson('/api/v1/notifications?unread=1')->assertJsonCount(1, 'data');
        $this->postJson('/api/v1/notifications/read-all')->assertJsonPath('data.updated', 1);

        // Muting tickets stops ticket notifications only.
        $this->putJson('/api/v1/notifications/preferences', ['category' => 'ticket', 'enabled' => false])
            ->assertOk()->assertJsonFragment(['category' => 'ticket', 'enabled' => false]);
        $this->actingInTenant($agent, $tenant);
        $this->postJson("/api/v1/help/tickets/{$ticket}/comments", ['body' => 'Any luck?'])->assertCreated();
        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/notifications/unread-count')->assertJsonPath('data.count', 0);

        // Nobody reads another person's notifications.
        $this->actingInTenant($agent, $tenant);
        $this->postJson("/api/v1/notifications/{$items[0]['id']}/read")->assertNotFound();
        $this->assertNotNull($task->json('data.id'));
    }

    public function test_notes_are_private_and_reorder_one_step_at_a_time(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($me = $this->makeMember($tenant, 'viewer'), $tenant);

        $a = $this->postJson('/api/v1/notes', ['text' => 'First'])->assertCreated()->json('data.id');
        $b = $this->postJson('/api/v1/notes', ['text' => 'Second', 'color' => 'sky', 'status' => 'in progress'])
            ->assertCreated()->assertJsonPath('data.status', 'in_progress')->json('data.id');
        $this->postJson('/api/v1/notes', ['text' => 'x', 'color' => 'neon'])->assertStatus(422);
        $this->assertSame(['Second', 'First'], array_column($this->getJson('/api/v1/notes')->json('data'), 'text'));

        $this->postJson("/api/v1/notes/{$b}/move", ['direction' => 1])->assertOk();
        $this->assertSame(['First', 'Second'], array_column($this->getJson('/api/v1/notes')->json('data'), 'text'));
        $this->postJson("/api/v1/notes/{$a}/move", ['direction' => -1])->assertOk(); // already first: no change
        $this->assertSame(['First', 'Second'], array_column($this->getJson('/api/v1/notes')->json('data'), 'text'));

        $this->patchJson("/api/v1/notes/{$a}", ['archived' => true])->assertOk();
        $this->getJson('/api/v1/notes')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/notes?archived=1')->assertJsonCount(1, 'data');

        $this->actingInTenant($this->makeMember($tenant, 'owner'), $tenant);
        $this->getJson('/api/v1/notes')->assertJsonCount(0, 'data');
        $this->patchJson("/api/v1/notes/{$b}", ['text' => 'hijack'])->assertNotFound();
        $this->deleteJson("/api/v1/notes/{$b}")->assertNotFound();
        $this->assertNotNull($me->id);
    }

    public function test_knowledge_base_drafts_publishing_votes_and_slugs(): void
    {
        $tenant = $this->makeTenant();
        $editor = $this->makeMember($tenant, 'admin');
        $reader = $this->makeMember($tenant, 'member');
        $this->actingInTenant($editor, $tenant);

        $cat = $this->postJson('/api/v1/kb/categories', ['name' => 'Getting started'])->assertCreated()->assertJsonPath('data.slug', 'getting-started')->json('data.id');
        $this->postJson('/api/v1/kb/categories', ['name' => 'Getting Started'])->assertStatus(422);
        $draft = $this->postJson('/api/v1/kb/articles', ['title' => 'Connect to the VPN', 'body' => "Step 1\nStep 2", 'categoryId' => $cat, 'tags' => ['VPN', 'vpn ', 'network']])
            ->assertCreated()->assertJsonPath('data.status', 'draft')->assertJsonPath('data.slug', 'connect-to-the-vpn')
            ->assertJsonPath('data.tags', ['vpn', 'network'])->json('data');
        $this->postJson('/api/v1/kb/articles', ['title' => 'Connect to the VPN', 'body' => 'again'])->assertJsonPath('data.slug', 'connect-to-the-vpn-2');

        $this->actingInTenant($reader, $tenant);
        $this->getJson('/api/v1/kb/articles')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/kb/articles/connect-to-the-vpn')->assertNotFound();
        $this->postJson('/api/v1/kb/articles', ['title' => 'Mine', 'body' => 'x'])->assertForbidden();

        $this->actingInTenant($editor, $tenant);
        $this->patchJson("/api/v1/kb/articles/{$draft['id']}", ['status' => 'published', 'title' => 'Connect to the office VPN', 'expectedUpdatedAt' => $draft['updatedAt']])
            ->assertOk()->assertJsonPath('data.slug', 'connect-to-the-vpn'); // links keep working
        $this->patchJson("/api/v1/kb/articles/{$draft['id']}", ['summary' => 'stale', 'expectedUpdatedAt' => '2000-01-01T00:00:00Z'])->assertStatus(409);

        $this->actingInTenant($reader, $tenant);
        $this->getJson('/api/v1/kb/articles?search=office')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/kb/articles/connect-to-the-vpn')->assertOk()->assertJsonPath('data.views', 1)->assertJsonPath('data.myVote', null);
        $this->postJson("/api/v1/kb/articles/{$draft['id']}/vote", ['helpful' => true])->assertOk()->assertJsonPath('data.helpfulCount', 1);
        $this->postJson("/api/v1/kb/articles/{$draft['id']}/vote", ['helpful' => true])->assertStatus(409);
        $this->postJson("/api/v1/kb/articles/{$draft['id']}/vote", ['helpful' => false])->assertOk()
            ->assertJsonPath('data.helpfulCount', 0)->assertJsonPath('data.notHelpfulCount', 1);
        $this->getJson('/api/v1/kb/categories')->assertJsonPath('data.0.articleCount', 1);

        $this->actingInTenant($editor, $tenant);
        $this->deleteJson("/api/v1/kb/categories/{$cat}")->assertOk()->assertJsonPath('data.uncategorised', 1);
        $this->getJson('/api/v1/kb/articles?categoryId=none')->assertJsonCount(2, 'data');
        $this->assertDatabaseHas('audit_logs', ['entity' => 'kb.article', 'action' => 'UPDATE', 'user_id' => $editor->id]);
    }
}
