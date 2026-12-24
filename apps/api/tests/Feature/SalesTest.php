<?php

namespace Tests\Feature;

use App\Models\Company;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SalesTest extends TestCase
{
    use RefreshDatabase;

    public function test_new_deal_starts_in_first_open_stage_with_its_probability(): void
    {
        $tenant = $this->makeTenant();
        $owner = $this->makeMember($tenant);
        $company = Company::factory()->create(['tenant_id' => $tenant->id, 'name' => 'Initech']);
        $this->actingInTenant($owner, $tenant);

        $this->postJson('/api/v1/sales/deals', [
            'name' => 'Initech renewal', 'companyId' => $company->id, 'amountCents' => 500000, 'currency' => 'eur', 'ownerId' => $owner->id,
        ])->assertCreated()
            ->assertJsonPath('data.stage', 'lead')
            ->assertJsonPath('data.status', 'open')
            ->assertJsonPath('data.probability', 10)
            ->assertJsonPath('data.currency', 'EUR')
            ->assertJsonPath('data.account', 'Initech')
            ->assertJsonPath('data.ownerName', $owner->name);
    }

    public function test_moving_to_won_and_back_derives_status_and_logs_activity(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $id = $this->postJson('/api/v1/sales/deals', ['name' => 'Big one', 'probability' => 40])
            ->assertJsonPath('data.probability', 40)->json('data.id');

        $this->postJson("/api/v1/sales/deals/{$id}/move", ['stage' => 'won'])
            ->assertOk()
            ->assertJsonPath('data.status', 'won')
            ->assertJsonPath('data.probability', 100);
        $this->assertNotNull($this->getJson("/api/v1/sales/deals/{$id}")->json('data.wonAt'));

        $this->postJson("/api/v1/sales/deals/{$id}/move", ['stage' => 'proposal'])
            ->assertJsonPath('data.status', 'open')
            ->assertJsonPath('data.wonAt', null);

        $this->postJson("/api/v1/sales/deals/{$id}/notes", ['body' => 'Called the buyer'])->assertCreated();

        $actions = collect($this->getJson("/api/v1/sales/deals/{$id}")->json('data.activity'))->pluck('action');
        $this->assertSame(1, $actions->filter(fn ($a) => $a === 'created')->count());
        $this->assertSame(2, $actions->filter(fn ($a) => $a === 'stage_change')->count());
        $this->assertContains('note', $actions);
    }

    public function test_status_cannot_be_set_directly_and_unknown_stage_is_rejected(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $id = $this->postJson('/api/v1/sales/deals', ['name' => 'D'])->json('data.id');

        $this->patchJson("/api/v1/sales/deals/{$id}", ['status' => 'won'])->assertOk()->assertJsonPath('data.status', 'open');
        $this->postJson("/api/v1/sales/deals/{$id}/move", ['stage' => 'nope'])->assertStatus(422);

        // Edit-form semantics: null probability on a stage change = stage default;
        // null probability/currency without a stage change leaves them alone.
        $this->patchJson("/api/v1/sales/deals/{$id}", ['stage' => 'negotiation', 'probability' => null, 'currency' => null])
            ->assertOk()->assertJsonPath('data.probability', 75)->assertJsonPath('data.currency', 'USD');
        $this->patchJson("/api/v1/sales/deals/{$id}", ['name' => 'D2', 'probability' => null])
            ->assertOk()->assertJsonPath('data.probability', 75);
    }

    public function test_pipeline_sums_per_stage_and_currency(): void
    {
        $tenant = $this->makeTenant();
        $this->actingInTenant($this->makeMember($tenant), $tenant);
        $this->postJson('/api/v1/sales/deals', ['name' => 'A', 'stage' => 'proposal', 'amountCents' => 1000, 'currency' => 'USD']);
        $this->postJson('/api/v1/sales/deals', ['name' => 'B', 'stage' => 'proposal', 'amountCents' => 2500, 'currency' => 'USD']);
        $this->postJson('/api/v1/sales/deals', ['name' => 'C', 'stage' => 'proposal', 'amountCents' => 700, 'currency' => 'INR']);

        $proposal = collect($this->getJson('/api/v1/sales/pipeline')->assertOk()->json('data'))->firstWhere('key', 'proposal');
        $this->assertSame(3, $proposal['count']);
        $totals = collect($proposal['totals'])->pluck('amountCents', 'currency')->all();
        $this->assertSame(['INR' => 700, 'USD' => 3500], collect($totals)->sortKeys()->all());
    }

    public function test_owner_and_company_must_belong_to_the_tenant(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $outsider = $this->makeMember($acme);
        $foreignCompany = Company::factory()->create(['tenant_id' => $acme->id]);

        $this->actingInTenant($this->makeMember($globex), $globex)
            ->postJson('/api/v1/sales/deals', ['name' => 'X', 'ownerId' => $outsider->id, 'companyId' => $foreignCompany->id])
            ->assertStatus(422)
            ->assertJsonFragment(['field' => 'ownerId'])
            ->assertJsonFragment(['field' => 'companyId']);
    }

    public function test_deals_are_tenant_isolated_and_permission_checked(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $this->actingInTenant($this->makeMember($acme), $acme);
        $id = $this->postJson('/api/v1/sales/deals', ['name' => 'Acme deal'])->json('data.id');

        $this->actingInTenant($this->makeMember($globex), $globex);
        $this->getJson("/api/v1/sales/deals/{$id}")->assertNotFound();
        $this->postJson("/api/v1/sales/deals/{$id}/move", ['stage' => 'won'])->assertNotFound();
        $this->getJson('/api/v1/sales/deals')->assertJsonCount(0, 'data');

        $this->actingInTenant($this->makeMember($acme, 'viewer'), $acme);
        $this->getJson('/api/v1/sales/deals')->assertOk()->assertJsonCount(1, 'data');
        $this->postJson('/api/v1/sales/deals', ['name' => 'Nope'])->assertForbidden();
        $this->deleteJson("/api/v1/sales/deals/{$id}")->assertForbidden();
    }

    public function test_user_directory_lists_only_own_tenant(): void
    {
        $acme = $this->makeTenant('acme');
        $globex = $this->makeTenant('globex');
        $me = $this->makeMember($acme, 'viewer', ['name' => 'Me']);
        $this->makeMember($acme, 'member', ['name' => 'Colleague']);
        $this->makeMember($globex, 'member', ['name' => 'Stranger']);
        User::factory()->create(['name' => 'Nobody']);

        $names = collect($this->actingInTenant($me, $acme)->getJson('/api/v1/users')->assertOk()->json('data'))->pluck('name')->all();
        $this->assertSame(['Colleague', 'Me'], $names);
    }
}
