<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\Contact;
use App\Models\Lead;
use App\Models\User;
use App\Models\UserPermissionOverride;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CrmTest extends TestCase
{
    use RefreshDatabase;

    public function test_lead_crud_round_trip(): void
    {
        $tenant = $this->makeTenant();
        $owner = $this->makeMember($tenant, 'owner');
        $this->actingInTenant($owner, $tenant);

        $created = $this->postJson('/api/v1/crm/leads', [
            'name' => 'Ada Lovelace',
            'company' => 'Analytical Engines',
            'email' => 'ada@example.test',
            'status' => 'qualified',
            'valueCents' => 2500000,
            'currency' => 'usd',
            'tags' => ['vip'],
        ])->assertCreated()
            ->assertJsonPath('data.status', 'qualified')
            ->assertJsonPath('data.valueCents', 2500000)
            ->assertJsonPath('data.currency', 'USD')
            ->assertJsonPath('data.tags', ['vip']);

        $id = $created->json('data.id');
        $this->assertDatabaseHas('leads', ['id' => $id, 'tenant_id' => $tenant->id, 'created_by' => $owner->id]);

        $this->getJson("/api/v1/crm/leads/{$id}")->assertOk()->assertJsonPath('data.name', 'Ada Lovelace');

        $this->patchJson("/api/v1/crm/leads/{$id}", ['score' => 90])
            ->assertOk()
            ->assertJsonPath('data.score', 90)
            ->assertJsonPath('data.name', 'Ada Lovelace');

        $this->deleteJson("/api/v1/crm/leads/{$id}")->assertOk();
        $this->getJson("/api/v1/crm/leads/{$id}")->assertNotFound()->assertJsonPath('errors.0.code', 'NOT_FOUND');
        $this->assertSoftDeleted('leads', ['id' => $id]);

        foreach (['CREATE', 'UPDATE', 'DELETE'] as $action) {
            $this->assertDatabaseHas('audit_logs', ['entity' => 'crm.lead', 'entity_id' => $id, 'action' => $action]);
        }
    }

    public function test_tenants_cannot_see_or_touch_each_others_records(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $acmeLead = Lead::factory()->create(['tenant_id' => $acme->id, 'name' => 'Acme Lead']);
        Lead::factory()->create(['tenant_id' => $globex->id, 'name' => 'Globex Lead']);

        $this->actingInTenant($this->makeMember($globex, 'owner'), $globex);

        $this->getJson('/api/v1/crm/leads')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.name', 'Globex Lead');
        $this->getJson("/api/v1/crm/leads/{$acmeLead->id}")->assertNotFound();
        $this->patchJson("/api/v1/crm/leads/{$acmeLead->id}", ['name' => 'Hijacked'])->assertNotFound();
        $this->deleteJson("/api/v1/crm/leads/{$acmeLead->id}")->assertNotFound();

        $this->assertDatabaseHas('leads', ['id' => $acmeLead->id, 'name' => 'Acme Lead', 'deleted_at' => null]);
    }

    public function test_contact_cannot_link_to_another_tenants_company(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $foreign = Company::factory()->create(['tenant_id' => $acme->id]);

        $this->actingInTenant($this->makeMember($globex, 'owner'), $globex)
            ->postJson('/api/v1/crm/contacts', ['firstName' => 'Jo', 'companyId' => $foreign->id])
            ->assertStatus(422)
            ->assertJsonPath('errors.0.field', 'companyId');
    }

    public function test_permissions_are_enforced_and_denials_audited(): void
    {
        $tenant = $this->makeTenant();
        $viewer = $this->makeMember($tenant, 'viewer');
        $this->actingInTenant($viewer, $tenant);

        $this->getJson('/api/v1/crm/leads')->assertOk();
        $this->postJson('/api/v1/crm/leads', ['name' => 'Nope'])
            ->assertForbidden()
            ->assertJsonPath('message', 'Missing required permission: crm.lead.create');

        $this->assertDatabaseHas('audit_logs', ['user_id' => $viewer->id, 'action' => 'ACCESS_DENIED']);
        $this->assertDatabaseCount('leads', 0);
    }

    public function test_deny_override_beats_a_wildcard_role_grant(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin'); // crm.*
        $lead = Lead::factory()->create(['tenant_id' => $tenant->id]);
        UserPermissionOverride::create([
            'tenant_id' => $tenant->id, 'user_id' => $admin->id,
            'permission_key' => 'crm.lead.delete', 'effect' => 'DENY',
        ]);

        $this->actingInTenant($admin, $tenant);
        $this->deleteJson("/api/v1/crm/leads/{$lead->id}")->assertForbidden();
        $this->patchJson("/api/v1/crm/leads/{$lead->id}", ['score' => 10])->assertOk();
    }

    public function test_user_without_any_role_is_denied_everything(): void
    {
        $tenant = $this->makeTenant();
        $user = User::factory()->create();
        $tenant->users()->attach($user->id, ['status' => 'active']);

        $this->actingInTenant($user, $tenant);
        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.permissions', []);
        $this->getJson('/api/v1/crm/leads')->assertForbidden();
    }

    public function test_unauthenticated_requests_get_401(): void
    {
        $this->getJson('/api/v1/crm/leads')->assertUnauthorized()->assertJsonPath('errors.0.code', 'UNAUTHENTICATED');
    }

    public function test_list_filters_search_sort_and_paginate(): void
    {
        $tenant = $this->makeTenant();
        foreach (['Charlie', 'Alice', 'Bob'] as $i => $name) {
            // Fixed emails: random factory ones can contain the search term ("ali") and match a second row.
            Lead::factory()->create(['tenant_id' => $tenant->id, 'name' => $name, 'status' => $i === 0 ? 'CONTACTED' : 'NEW', 'company' => 'Co '.$name, 'email' => strtolower($name).'@example.test']);
        }
        $this->actingInTenant($this->makeMember($tenant), $tenant);

        $this->getJson('/api/v1/crm/leads?sort=name&pageSize=2')
            ->assertOk()
            ->assertJsonPath('data.0.name', 'Alice')
            ->assertJsonPath('data.1.name', 'Bob')
            ->assertJsonPath('meta.pagination.totalItems', 3)
            ->assertJsonPath('meta.pagination.totalPages', 2)
            ->assertJsonPath('meta.pagination.hasNextPage', true);

        $this->getJson('/api/v1/crm/leads?status=contacted')->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Charlie');
        $this->getJson('/api/v1/crm/leads?search=aLI')->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Alice');
        $this->getJson('/api/v1/crm/leads?search=%25')->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/crm/leads?sort=password')->assertOk()->assertJsonCount(3, 'data');
        $this->getJson('/api/v1/crm/leads?pageSize=1000')->assertJsonPath('meta.pagination.pageSize', 100);
    }

    public function test_convert_creates_contact_and_company_once(): void
    {
        $tenant = $this->makeTenant();
        $existing = Company::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Analytical Engines']);
        $lead = Lead::factory()->create([
            'tenant_id' => $tenant->id, 'name' => 'Ada King Lovelace', 'company' => 'analytical engines', 'email' => 'ada@example.test',
        ]);
        $this->actingInTenant($this->makeMember($tenant), $tenant);

        $first = $this->postJson("/api/v1/crm/leads/{$lead->id}/convert")
            ->assertOk()
            ->assertJsonPath('data.companyId', $existing->id);
        $contactId = $first->json('data.contactId');

        $contact = Contact::withoutGlobalScopes()->findOrFail($contactId);
        $this->assertSame('Ada', $contact->first_name);
        $this->assertSame('King Lovelace', $contact->last_name);
        $this->assertSame($tenant->id, $contact->tenant_id);

        $this->postJson("/api/v1/crm/leads/{$lead->id}/convert")
            ->assertOk()
            ->assertJsonPath('data.contactId', $contactId);

        $this->assertSame(1, Contact::withoutGlobalScopes()->count());
        $this->assertSame(1, Company::withoutGlobalScopes()->count());
        $this->getJson("/api/v1/crm/leads/{$lead->id}")->assertJsonPath('data.status', 'converted');
    }

    public function test_status_converted_cannot_be_set_directly(): void
    {
        $tenant = $this->makeTenant();
        $lead = Lead::factory()->create(['tenant_id' => $tenant->id]);
        $this->actingInTenant($this->makeMember($tenant), $tenant)
            ->patchJson("/api/v1/crm/leads/{$lead->id}", ['status' => 'converted'])
            ->assertStatus(422);
    }

    public function test_stale_update_is_rejected_with_409(): void
    {
        $tenant = $this->makeTenant();
        $company = Company::factory()->create(['tenant_id' => $tenant->id]);
        $this->actingInTenant($this->makeMember($tenant), $tenant);

        $this->patchJson("/api/v1/crm/companies/{$company->id}", [
            'name' => 'Renamed',
            'expectedUpdatedAt' => $company->updated_at->copy()->subMinute()->toIso8601String(),
        ])->assertStatus(409)->assertJsonPath('errors.0.code', 'CONFLICT');

        $this->patchJson("/api/v1/crm/companies/{$company->id}", [
            'name' => 'Renamed',
            'expectedUpdatedAt' => $company->updated_at->toIso8601String(),
        ])->assertOk()->assertJsonPath('data.name', 'Renamed');
    }

    public function test_company_contacts_and_contact_name_composition(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);

        $companyId = $this->postJson('/api/v1/crm/companies', [
            'name' => 'Initech', 'status' => 'customer', 'annualRevenueCents' => 120000000, 'currency' => 'EUR',
        ])->assertCreated()->assertJsonPath('data.status', 'customer')->json('data.id');

        $this->postJson('/api/v1/crm/contacts', ['firstName' => 'Peter', 'lastName' => 'Gibbons', 'companyId' => $companyId])
            ->assertCreated()
            ->assertJsonPath('data.name', 'Peter Gibbons');

        $this->getJson("/api/v1/crm/companies/{$companyId}/contacts")->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/crm/companies/{$companyId}")->assertJsonPath('data.contactCount', 1);
        $this->getJson("/api/v1/crm/contacts?companyId={$companyId}")->assertJsonCount(1, 'data');
    }
}
