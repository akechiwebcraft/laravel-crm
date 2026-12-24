<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Lead;
use App\Models\UserPermissionOverride;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CrmActivityTest extends TestCase
{
    use RefreshDatabase;

    public function test_activities_are_logged_on_a_record_listed_and_scheduled_ones_go_overdue(): void
    {
        $tenant = $this->makeTenant();
        $member = $this->makeMember($tenant, 'member');
        $colleague = $this->makeMember($tenant, 'member');
        $lead = Lead::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Priya Shah']);
        $stamp = $lead->updated_at->toIso8601String();
        $this->actingInTenant($member, $tenant);

        $call = $this->postJson('/api/v1/crm/activities', [
            'type' => 'call', 'subject' => 'Intro call', 'direction' => 'outbound', 'relatedType' => 'lead', 'relatedId' => $lead->id,
        ])->assertCreated()
            ->assertJsonPath('data.status', 'done')
            ->assertJsonPath('data.relatedName', 'Priya Shah')
            ->assertJsonPath('data.owner.id', $member->id)
            ->assertJsonPath('data.canEdit', true);
        $this->assertNotNull($call->json('data.completedAt'));
        $lead->refresh();
        $this->assertNotNull($lead->last_activity_at);
        $this->assertSame($stamp, $lead->updated_at->toIso8601String()); // logging doesn't break the lead's edit lock

        // Direction is dropped for a note; a scheduled follow-up needs a date.
        $this->postJson('/api/v1/crm/activities', ['type' => 'note', 'subject' => 'Budget approved', 'direction' => 'inbound', 'relatedType' => 'lead', 'relatedId' => $lead->id])
            ->assertCreated()->assertJsonPath('data.direction', null);
        $this->postJson('/api/v1/crm/activities', ['type' => 'task', 'subject' => 'Send quote', 'status' => 'scheduled', 'relatedType' => 'lead', 'relatedId' => $lead->id])
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'dueAt');

        // Assigned to a colleague: they are notified, and it turns overdue once past due.
        $late = $this->postJson('/api/v1/crm/activities', [
            'type' => 'task', 'subject' => 'Send quote', 'status' => 'scheduled', 'dueAt' => now()->subDay()->toIso8601String(),
            'ownerId' => $colleague->id, 'relatedType' => 'lead', 'relatedId' => $lead->id,
        ])->assertCreated()->assertJsonPath('data.status', 'overdue');
        $this->postJson('/api/v1/crm/activities', [
            'type' => 'meeting', 'subject' => 'Demo', 'status' => 'scheduled', 'dueAt' => now()->addDays(2)->toIso8601String(), 'relatedType' => 'lead', 'relatedId' => $lead->id,
        ])->assertCreated()->assertJsonPath('data.status', 'scheduled');
        $this->assertDatabaseHas('notifications', ['user_id' => $colleague->id]);

        $this->getJson("/api/v1/crm/activities?relatedType=lead&relatedId={$lead->id}")->assertOk()->assertJsonCount(4, 'data');
        $this->getJson('/api/v1/crm/activities?status=overdue')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $late->json('data.id'));
        $this->getJson('/api/v1/crm/activities?status=scheduled')->assertJsonCount(2, 'data')->assertJsonPath('data.0.subject', 'Send quote'); // due first
        $this->getJson('/api/v1/crm/activities?type=call')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/crm/activities?search=budget')->assertJsonCount(1, 'data');

        $this->actingInTenant($colleague, $tenant);
        $this->getJson('/api/v1/crm/activities?mine=1')->assertJsonCount(1, 'data');

        // Unknown or other-tenant records are refused.
        $other = $this->makeTenant('globex');
        $foreign = Lead::factory()->create(['tenant_id' => $other->id]);
        $this->postJson('/api/v1/crm/activities', ['type' => 'note', 'subject' => 'x', 'relatedType' => 'lead', 'relatedId' => $foreign->id])
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'relatedId');
        $this->assertDatabaseHas('audit_logs', ['entity' => 'crm.activity', 'action' => 'CREATE']);
    }

    public function test_authors_edit_their_own_others_only_complete_and_delete_needs_the_permission(): void
    {
        $tenant = $this->makeTenant();
        $author = $this->makeMember($tenant, 'member');
        $colleague = $this->makeMember($tenant, 'member');
        $admin = $this->makeMember($tenant, 'admin');
        $viewer = $this->makeMember($tenant, 'viewer');
        $company = Company::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Globex Ltd']);

        $this->actingInTenant($author, $tenant);
        $id = $this->postJson('/api/v1/crm/activities', [
            'type' => 'task', 'subject' => 'Renewal call', 'status' => 'scheduled', 'dueAt' => now()->addDay()->toIso8601String(), 'relatedType' => 'company', 'relatedId' => $company->id,
        ])->assertCreated()->json('data.id');
        $this->patchJson("/api/v1/crm/activities/{$id}", ['subject' => 'Renewal call (moved)'])->assertOk();

        $this->actingInTenant($colleague, $tenant);
        $this->patchJson("/api/v1/crm/activities/{$id}", ['subject' => 'Hijacked'])->assertForbidden();
        $done = $this->patchJson("/api/v1/crm/activities/{$id}", ['status' => 'done'])->assertOk()->assertJsonPath('data.status', 'done');
        $this->assertNotNull($done->json('data.completedAt'));
        $this->assertNotNull($company->fresh()->last_activity_at);
        $this->patchJson("/api/v1/crm/activities/{$id}", ['status' => 'scheduled'])->assertOk()->assertJsonPath('data.completedAt', null);
        $this->deleteJson("/api/v1/crm/activities/{$id}")->assertForbidden();

        // A viewer reads but cannot log or complete.
        $this->actingInTenant($viewer, $tenant);
        $this->getJson('/api/v1/crm/activities')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.canDelete', false);
        $this->postJson('/api/v1/crm/activities', ['type' => 'note', 'subject' => 'x', 'relatedType' => 'company', 'relatedId' => $company->id])->assertForbidden();
        $this->patchJson("/api/v1/crm/activities/{$id}", ['status' => 'done'])->assertForbidden();

        $this->actingInTenant($admin, $tenant);
        $this->deleteJson("/api/v1/crm/activities/{$id}")->assertOk();
        $this->assertDatabaseMissing('crm_activities', ['id' => $id]);
    }

    public function test_activities_on_records_you_cannot_read_stay_hidden(): void
    {
        $tenant = $this->makeTenant();
        $owner = $this->makeMember($tenant, 'owner');
        $leadsOnly = $this->makeMember($tenant, 'member');
        UserPermissionOverride::create(['tenant_id' => $tenant->id, 'user_id' => $leadsOnly->id, 'permission_key' => 'crm.company.read', 'effect' => 'DENY']);
        $lead = Lead::factory()->create(['tenant_id' => $tenant->id]);
        $company = Company::factory()->create(['tenant_id' => $tenant->id]);

        $this->actingInTenant($owner, $tenant);
        $this->postJson('/api/v1/crm/activities', ['type' => 'note', 'subject' => 'On the lead', 'relatedType' => 'lead', 'relatedId' => $lead->id])->assertCreated();
        $hidden = $this->postJson('/api/v1/crm/activities', ['type' => 'note', 'subject' => 'On the company', 'relatedType' => 'company', 'relatedId' => $company->id])->assertCreated()->json('data.id');

        $this->actingInTenant($leadsOnly, $tenant);
        $this->getJson('/api/v1/crm/activities')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.subject', 'On the lead');
        $this->getJson("/api/v1/crm/activities?relatedType=company&relatedId={$company->id}")->assertForbidden();
        $this->patchJson("/api/v1/crm/activities/{$hidden}", ['status' => 'done'])->assertNotFound();
        $this->postJson('/api/v1/crm/activities', ['type' => 'note', 'subject' => 'x', 'relatedType' => 'company', 'relatedId' => $company->id])->assertForbidden();

        // Another workspace sees nothing.
        $globex = $this->makeTenant('globex');
        $this->actingInTenant($this->makeMember($globex, 'owner'), $globex);
        $this->getJson('/api/v1/crm/activities')->assertOk()->assertJsonCount(0, 'data');
        $this->deleteJson("/api/v1/crm/activities/{$hidden}")->assertNotFound();
    }
}
