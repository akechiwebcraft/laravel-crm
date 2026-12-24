<?php

namespace Tests;

use App\Authorization\GrantResolver;
use App\Models\Tenant;
use App\Models\User;
use App\Tenancy\CurrentTenant;
use App\Tenancy\TenantProvisioner;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected function makeTenant(string $slug = 'acme'): Tenant
    {
        $provisioner = app(TenantProvisioner::class);
        $provisioner->syncCatalog();
        $tenant = Tenant::create(['name' => ucfirst($slug), 'slug' => $slug, 'status' => 'active']);
        $provisioner->syncSystemRoles($tenant);
        $provisioner->syncDealStages($tenant);

        return $tenant;
    }

    protected function makeMember(Tenant $tenant, string $role = 'owner', array $attributes = []): User
    {
        $user = User::factory()->create($attributes);
        app(TenantProvisioner::class)->addMember($tenant, $user, $role);

        return $user;
    }

    /** Authenticate subsequent requests as $user in $tenant via a real bearer token. */
    protected function actingInTenant(User $user, Tenant $tenant): static
    {
        $token = $user->createToken('test');
        $token->accessToken->forceFill(['tenant_id' => $tenant->id])->save();

        // Request-scoped state does not reset between requests inside one
        // test, so drop it explicitly when switching identities.
        $this->app['auth']->forgetGuards();
        $this->app->forgetInstance(GrantResolver::class);
        $this->app->forgetInstance(CurrentTenant::class);

        return $this->withToken($token->plainTextToken);
    }
}
