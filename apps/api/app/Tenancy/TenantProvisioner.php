<?php

namespace App\Tenancy;

use App\Models\DealStage;
use App\Models\Permission;
use App\Models\Role;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Idempotent setup shared by the seeder and tests: permission catalog,
 * system roles per tenant, memberships and role assignments.
 */
final class TenantProvisioner
{
    public function syncCatalog(): void
    {
        foreach (config('permissions.catalog') as $key => $meta) {
            Permission::updateOrCreate(['key' => $key], $meta);
        }
    }

    public function syncSystemRoles(Tenant $tenant): void
    {
        foreach (config('permissions.system_roles') as $slug => $def) {
            $role = Role::withTrashed()->updateOrCreate(
                ['tenant_id' => $tenant->id, 'slug' => $slug],
                ['name' => $def['name'], 'is_system' => true, 'deleted_at' => null],
            );
            $role->permissions()->sync(Permission::whereIn('key', $def['permissions'])->pluck('id'));
        }
    }

    /** Seeds the default pipeline stages for a tenant that has none yet. */
    public function syncDealStages(Tenant $tenant): void
    {
        if (DealStage::withoutGlobalScopes()->where('tenant_id', $tenant->id)->exists()) {
            return;
        }
        foreach (DealStage::DEFAULTS as $stage) {
            DealStage::withoutGlobalScopes()->create(['tenant_id' => $tenant->id, 'is_won' => false, 'is_lost' => false, ...$stage]);
        }
    }

    public function addMember(Tenant $tenant, User $user, string $roleSlug): void
    {
        $tenant->users()->syncWithoutDetaching([$user->id => ['status' => 'active']]);

        $role = Role::where('tenant_id', $tenant->id)->where('slug', $roleSlug)->firstOrFail();
        DB::table('user_roles')->insertOrIgnore([
            'tenant_id' => $tenant->id,
            'user_id' => $user->id,
            'role_id' => $role->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
