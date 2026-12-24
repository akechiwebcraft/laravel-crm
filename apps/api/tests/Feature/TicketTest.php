<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TicketTest extends TestCase
{
    use RefreshDatabase;

    private function open(array $data): string
    {
        return $this->postJson('/api/v1/help/tickets', $data)->assertCreated()->json('data.id');
    }

    public function test_reporters_see_only_their_own_tickets_and_no_internal_notes(): void
    {
        $tenant = $this->makeTenant();
        $alice = $this->makeMember($tenant, 'member');
        $bob = $this->makeMember($tenant, 'member');
        $agent = $this->makeMember($tenant, 'admin');

        $this->actingInTenant($alice, $tenant);
        $this->postJson('/api/v1/help/tickets', ['subject' => 'VPN is down', 'priority' => 'high', 'tags' => ['VPN', ' vpn ', 'Network']])
            ->assertCreated()
            ->assertJsonPath('data.key', 'TCK-1')
            ->assertJsonPath('data.status', 'open')
            ->assertJsonPath('data.priority', 'high')
            ->assertJsonPath('data.tags', ['vpn', 'network'])
            ->assertJsonPath('data.reporterName', $alice->name);
        $ticket = $this->getJson('/api/v1/help/tickets')->json('data.0.id');
        // Reporters can neither route their ticket nor triage it.
        $this->postJson('/api/v1/help/tickets', ['subject' => 'Assign me', 'assigneeId' => $agent->id])->assertStatus(422);
        $this->patchJson("/api/v1/help/tickets/{$ticket}", ['status' => 'closed'])->assertForbidden();
        $this->postJson("/api/v1/help/tickets/{$ticket}/comments", ['body' => 'x', 'internal' => true])->assertForbidden();

        $this->actingInTenant($bob, $tenant);
        $this->open(['subject' => 'Printer jam']);
        $this->getJson('/api/v1/help/tickets')->assertJsonCount(1, 'data')->assertJsonPath('data.0.key', 'TCK-2');
        $this->getJson("/api/v1/help/tickets/{$ticket}")->assertNotFound();
        $this->postJson("/api/v1/help/tickets/{$ticket}/comments", ['body' => 'me too'])->assertNotFound();

        $this->actingInTenant($agent, $tenant);
        $this->getJson('/api/v1/help/tickets')->assertJsonCount(2, 'data');
        $this->postJson("/api/v1/help/tickets/{$ticket}/comments", ['body' => 'Probably the cert', 'internal' => true])->assertCreated()
            ->assertJsonPath('data.firstResponseAt', null); // an internal note is not a response
        $this->postJson("/api/v1/help/tickets/{$ticket}/comments", ['body' => 'Looking into it'])->assertCreated()
            ->assertJsonCount(2, 'data.comments');
        $this->assertNotNull($this->getJson("/api/v1/help/tickets/{$ticket}")->json('data.firstResponseAt'));

        $this->actingInTenant($alice, $tenant);
        $this->getJson("/api/v1/help/tickets/{$ticket}")
            ->assertJsonCount(1, 'data.comments')
            ->assertJsonPath('data.comments.0.body', 'Looking into it')
            ->assertJsonCount(0, 'data.activity');

        $other = $this->makeTenant('globex');
        $this->actingInTenant($this->makeMember($other), $other);
        $this->getJson('/api/v1/help/tickets')->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/help/tickets/{$ticket}")->assertNotFound();
        $this->open(['subject' => 'Numbers are per tenant']);
        $this->getJson('/api/v1/help/tickets')->assertJsonPath('data.0.key', 'TCK-1');
    }

    public function test_triage_writes_activity_and_reporter_reply_reopens(): void
    {
        $tenant = $this->makeTenant();
        $reporter = $this->makeMember($tenant, 'member');
        $agent = $this->makeMember($tenant, 'admin');

        $this->actingInTenant($agent, $tenant);
        $billing = $this->postJson('/api/v1/help/categories', ['name' => 'Billing'])->assertCreated()->json('data.id');
        $this->postJson('/api/v1/help/categories', ['name' => 'billing'])->assertStatus(422)
            ->assertJsonPath('errors.0.message', 'There is already a category called "Billing".');

        $this->actingInTenant($reporter, $tenant);
        $ticket = $this->open(['subject' => 'Invoice wrong', 'categoryId' => $billing]);

        $this->actingInTenant($agent, $tenant);
        $this->patchJson("/api/v1/help/tickets/{$ticket}", ['assigneeId' => $agent->id, 'priority' => 'urgent', 'status' => 'pending'])
            ->assertOk()->assertJsonPath('data.assigneeName', $agent->name)->assertJsonPath('data.status', 'pending');
        $this->patchJson("/api/v1/help/tickets/{$ticket}", ['status' => 'resolved'])->assertOk()
            ->assertJsonPath('data.status', 'resolved');
        $this->assertNotNull($this->getJson("/api/v1/help/tickets/{$ticket}")->json('data.resolvedAt'));
        $this->patchJson("/api/v1/help/tickets/{$ticket}", ['status' => 'bogus'])->assertStatus(422);
        $this->getJson('/api/v1/help/tickets?assigneeId=me')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/help/tickets?status=open,pending')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/help/tickets?search=TCK-1')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/help/tickets?search=invoice')->assertJsonCount(1, 'data');

        $this->actingInTenant($reporter, $tenant);
        $this->postJson("/api/v1/help/tickets/{$ticket}/comments", ['body' => 'Still wrong'])->assertCreated()
            ->assertJsonPath('data.status', 'open')->assertJsonPath('data.resolvedAt', null);

        $this->actingInTenant($agent, $tenant);
        $actions = collect($this->getJson("/api/v1/help/tickets/{$ticket}")->json('data.activity'))->pluck('action')->reverse()->values()->all();
        $this->assertSame(['created', 'status_changed', 'priority_changed', 'assigned', 'status_changed', 'status_changed'], $actions);
        $this->getJson('/api/v1/help/tickets/stats')->assertJsonPath('data.byStatus.open', 1)->assertJsonPath('data.assignedToMeOpen', 1);

        // Deleting a category uncategorises its tickets.
        $this->deleteJson("/api/v1/help/categories/{$billing}")->assertOk()->assertJsonPath('data.uncategorised', 1);
        $this->getJson("/api/v1/help/tickets/{$ticket}")->assertJsonPath('data.categoryId', null);
    }

    public function test_stale_updates_conflict_and_bulk_reports_per_item(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant, 'admin'), $tenant);
        $a = $this->open(['subject' => 'First one']);
        $b = $this->open(['subject' => 'Second one']);

        $this->postJson('/api/v1/help/tickets/bulk', ['action' => 'resolve', 'ids' => [$a, $b, '00000000-0000-4000-8000-000000000000']])
            ->assertOk()
            ->assertJsonPath('data.succeeded', 2)
            ->assertJsonPath('data.failed', 1)
            ->assertJsonPath('data.errors.0.message', 'Ticket not found.');
        $this->getJson('/api/v1/help/tickets?status=resolved')->assertJsonCount(2, 'data');
        $this->postJson('/api/v1/help/tickets/bulk', ['action' => 'change-status', 'ids' => [$a]])->assertStatus(422);

        $this->patchJson("/api/v1/help/tickets/{$a}", ['priority' => 'low', 'expectedUpdatedAt' => '2020-01-01T00:00:00Z'])->assertStatus(409);
    }
}
