<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminWorkplaceTest extends TestCase
{
    use RefreshDatabase;

    public function test_switching_a_module_off_denies_it_to_everyone_including_owners(): void
    {
        $tenant = $this->makeTenant();
        $owner = $this->makeMember($tenant, 'owner');
        $member = $this->makeMember($tenant, 'member');

        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/settings/modules')->assertForbidden();
        $this->getJson('/api/v1/crm/leads')->assertOk();

        $this->actingInTenant($owner, $tenant);
        $this->putJson('/api/v1/settings/modules/crm', ['enabled' => false])->assertOk()->assertJsonPath('data.0.enabled', false);
        $this->putJson('/api/v1/settings/modules/nope', ['enabled' => false])->assertNotFound();
        $this->getJson('/api/v1/crm/leads')->assertForbidden();
        $this->getJson('/api/v1/auth/me')->assertJsonPath('data.disabledPrefixes', ['crm.']);

        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/crm/leads')->assertForbidden();
        $this->assertNotContains('crm.lead.read', $this->getJson('/api/v1/auth/me')->json('data.permissions'));
        $this->getJson('/api/v1/search?q=ab&type=lead')->assertJsonPath('data.total', 0);

        $this->actingInTenant($owner, $tenant);
        $this->putJson('/api/v1/settings/modules/crm', ['enabled' => true])->assertOk();
        $this->getJson('/api/v1/crm/leads')->assertOk();

        $this->putJson('/api/v1/settings/modules/workplace', ['enabled' => false])->assertOk();
        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/workplace/announcements')->assertNotFound();
    }

    public function test_custom_fields_are_validated_on_crm_records(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $member = $this->makeMember($tenant, 'member');

        $this->actingInTenant($admin, $tenant);
        $this->postJson('/api/v1/settings/custom-fields', ['entity' => 'lead', 'key' => 'Bad Key', 'label' => 'x', 'type' => 'text'])->assertUnprocessable();
        $this->postJson('/api/v1/settings/custom-fields', ['entity' => 'lead', 'key' => 'tier', 'label' => 'Tier', 'type' => 'select'])->assertUnprocessable(); // no options
        $tier = $this->postJson('/api/v1/settings/custom-fields', ['entity' => 'lead', 'key' => 'tier', 'label' => 'Tier', 'type' => 'select', 'required' => true, 'options' => ['Gold', 'Silver']])->assertCreated()->json('data');
        $this->postJson('/api/v1/settings/custom-fields', ['entity' => 'lead', 'key' => 'seats', 'label' => 'Seats', 'type' => 'number'])->assertCreated();
        $this->postJson('/api/v1/settings/custom-fields', ['entity' => 'lead', 'key' => 'tier', 'label' => 'Dup', 'type' => 'text'])->assertUnprocessable();

        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/settings/custom-fields?entity=lead')->assertOk()->assertJsonCount(2, 'data');
        $this->postJson('/api/v1/settings/custom-fields', ['entity' => 'lead', 'key' => 'x', 'label' => 'x', 'type' => 'text'])->assertForbidden();

        $this->postJson('/api/v1/crm/leads', ['name' => 'Acme'])->assertUnprocessable()->assertJsonPath('errors.0.field', 'customFields.tier');
        $this->postJson('/api/v1/crm/leads', ['name' => 'Acme', 'customFields' => ['tier' => 'Bronze']])->assertUnprocessable();
        $this->postJson('/api/v1/crm/leads', ['name' => 'Acme', 'customFields' => ['tier' => 'Gold', 'seats' => 'many']])->assertUnprocessable()->assertJsonPath('errors.0.field', 'customFields.seats');
        $this->postJson('/api/v1/crm/leads', ['name' => 'Acme', 'customFields' => ['tier' => 'Gold', 'ghost' => 1]])->assertUnprocessable();
        $lead = $this->postJson('/api/v1/crm/leads', ['name' => 'Acme', 'customFields' => ['tier' => 'Gold', 'seats' => '25']])->assertCreated()->json('data');
        $this->assertEquals(['tier' => 'Gold', 'seats' => 25], $lead['customFields']);

        // Updating other fields leaves custom values alone; clearing a required one is refused.
        $lead = $this->patchJson("/api/v1/crm/leads/{$lead['id']}", ['company' => 'Acme Inc', 'expectedUpdatedAt' => $lead['updatedAt']])->assertOk()->json('data');
        $this->assertSame('Gold', $lead['customFields']['tier']);
        $this->patchJson("/api/v1/crm/leads/{$lead['id']}", ['customFields' => ['tier' => null]])->assertUnprocessable();

        // A used field cannot be deleted, only archived; archived values are kept.
        $this->actingInTenant($admin, $tenant);
        $this->deleteJson("/api/v1/settings/custom-fields/{$tier['id']}")->assertConflict();
        $this->patchJson("/api/v1/settings/custom-fields/{$tier['id']}", ['archived' => true])->assertOk();
        $this->patchJson("/api/v1/settings/custom-fields/{$tier['id']}", ['type' => 'text'])->assertUnprocessable();
        $lead = $this->patchJson("/api/v1/crm/leads/{$lead['id']}", ['customFields' => ['seats' => 30]])->assertOk()->json('data');
        $this->assertEquals(['tier' => 'Gold', 'seats' => 30], $lead['customFields']);
    }

    public function test_api_keys_are_scoped_and_cannot_exceed_their_maker(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');

        $this->actingInTenant($admin, $tenant);
        $this->postJson('/api/v1/settings/api-keys', ['name' => 'Zapier', 'scopes' => ['*'], 'expiresInDays' => 30])->assertUnprocessable();
        $this->postJson('/api/v1/settings/api-keys', ['name' => 'Zapier', 'scopes' => ['crm.lead.read'], 'expiresInDays' => 999])->assertUnprocessable();
        $created = $this->postJson('/api/v1/settings/api-keys', ['name' => 'Zapier', 'scopes' => ['crm.lead.read'], 'expiresInDays' => 30])->assertCreated()->json('data');
        $this->assertStringContainsString('|', $created['secret']);
        $this->assertArrayNotHasKey('secret', $this->getJson('/api/v1/settings/api-keys')->json('data.0'));

        // Use the key for real: a fresh request with only the bearer secret.
        $this->app['auth']->forgetGuards();
        $this->flushHeaders();
        $headers = ['Authorization' => 'Bearer '.$created['secret']];
        $this->getJson('/api/v1/crm/leads', $headers)->assertOk();
        $this->postJson('/api/v1/crm/leads', ['name' => 'Nope'], $headers)->assertForbidden();
        $this->getJson('/api/v1/sales/deals', $headers)->assertForbidden();
        $this->postJson('/api/v1/settings/api-keys', ['name' => 'x', 'scopes' => ['crm.lead.read'], 'expiresInDays' => 1], $headers)->assertForbidden();

        // Revoked: the key stops working.
        $this->app['auth']->forgetGuards();
        $this->actingInTenant($admin, $tenant);
        $this->deleteJson("/api/v1/settings/api-keys/{$created['id']}")->assertOk();
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/crm/leads', $headers)->assertUnauthorized();
    }

    public function test_workplace_assets_announcements_policies_and_expenses(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $member = $this->makeMember($tenant, 'member');
        $other = $this->makeMember($tenant, 'member');

        $this->actingInTenant($admin, $tenant);
        $emp = $this->postJson('/api/v1/hr/employees', ['name' => 'Member', 'userId' => $member->id])->json('data.id');
        $asset = $this->postJson('/api/v1/workplace/assets', ['name' => 'MacBook', 'assetTag' => 'LT-1', 'purchaseCostCents' => 200000, 'currency' => 'USD'])->assertCreated()->json('data');
        $this->postJson('/api/v1/workplace/assets', ['name' => 'Other', 'assetTag' => 'LT-1'])->assertUnprocessable();
        $this->postJson("/api/v1/workplace/assets/{$asset['id']}/assign", ['employeeId' => $emp])->assertOk()->assertJsonPath('data.status', 'assigned');
        $this->postJson("/api/v1/workplace/assets/{$asset['id']}/assign", ['employeeId' => $emp])->assertConflict();
        $this->deleteJson("/api/v1/workplace/assets/{$asset['id']}")->assertConflict();

        $ann = $this->postJson('/api/v1/workplace/announcements', ['title' => 'Office closed Friday', 'body' => 'Enjoy the long weekend.', 'requiresAck' => true])->assertCreated()->json('data');
        $pol = $this->postJson('/api/v1/workplace/policies', ['title' => 'Remote work', 'content' => 'Version one text.', 'requiresAck' => true])->assertCreated()->json('data');

        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/workplace/my-assets')->assertJsonPath('data.0.name', 'MacBook');
        $this->getJson('/api/v1/workplace/announcements')->assertJsonCount(0, 'data'); // draft
        $this->getJson('/api/v1/workplace/policies')->assertJsonCount(0, 'data');

        $this->actingInTenant($admin, $tenant);
        $this->postJson("/api/v1/workplace/announcements/{$ann['id']}/publish")->assertOk();
        $this->postJson("/api/v1/workplace/policies/{$pol['id']}/publish")->assertOk();

        $this->actingInTenant($member, $tenant);
        $this->postJson("/api/v1/workplace/announcements/{$ann['id']}/ack")->assertOk()->assertJsonPath('data.acknowledged', true);
        $this->postJson("/api/v1/workplace/policies/{$pol['id']}/ack")->assertOk()->assertJsonPath('data.acknowledged', true);

        // A new version of the text needs acknowledging again.
        $this->actingInTenant($admin, $tenant);
        $p = $this->getJson("/api/v1/workplace/policies/{$pol['id']}")->json('data');
        $this->patchJson("/api/v1/workplace/policies/{$pol['id']}", ['content' => 'Version two text.', 'expectedUpdatedAt' => $p['updatedAt']])->assertOk()->assertJsonPath('data.version', 2);
        $this->assertSame(1, collect($this->getJson('/api/v1/workplace/announcements?scope=manage')->json('data'))->first()['ackCount']);
        $this->actingInTenant($member, $tenant);
        $this->getJson("/api/v1/workplace/policies/{$pol['id']}")->assertJsonPath('data.acknowledged', false);

        // Expenses: draft → submit → someone else approves → reimbursed.
        $claim = $this->postJson('/api/v1/workplace/expenses', ['title' => 'Client visit', 'currency' => 'usd'])->assertCreated()->json('data');
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/submit")->assertUnprocessable();
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/items", ['description' => 'Taxi', 'amountCents' => 2350, 'expenseDate' => '2099-01-01'])->assertUnprocessable();
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/items", ['description' => 'Taxi', 'amountCents' => 2350, 'expenseDate' => now()->toDateString()])->assertOk();
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/items", ['description' => 'Lunch', 'amountCents' => 1800, 'expenseDate' => now()->toDateString()])->assertOk()->assertJsonPath('data.totalCents', 4150);
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/submit")->assertOk()->assertJsonPath('data.status', 'submitted');
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/items", ['description' => 'Late', 'amountCents' => 100, 'expenseDate' => now()->toDateString()])->assertConflict();
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/approve")->assertForbidden();

        $this->actingInTenant($other, $tenant);
        $this->getJson("/api/v1/workplace/expenses/{$claim['id']}")->assertNotFound();

        $this->actingInTenant($admin, $tenant);
        $this->assertSame(1, $this->getJson('/api/v1/approvals/inbox')->json('data.counts.expense'));
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/reimburse")->assertConflict();
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/reject")->assertUnprocessable();
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/approve")->assertOk()->assertJsonPath('data.status', 'approved');
        $this->postJson("/api/v1/workplace/expenses/{$claim['id']}/reimburse")->assertOk()->assertJsonPath('data.status', 'reimbursed');
    }
}
