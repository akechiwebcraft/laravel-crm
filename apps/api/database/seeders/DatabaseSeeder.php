<?php

namespace Database\Seeders;

use App\Models\Tenant;
use App\Models\User;
use App\Tenancy\TenantProvisioner;
use Illuminate\Database\Seeder;

/**
 * Idempotent; safe to run on every deploy.
 *
 * Without the permission catalog and roles every authenticated route 403s
 * (RBAC denies by default), so this is required, not demo data. No CRM rows
 * are seeded here: sample data is the separate, opt-in DemoDataSeeder. The
 * owner account is created only when an email and a password are both given
 * (see config/seed.php): there is never a default credential.
 */
class DatabaseSeeder extends Seeder
{
    public function run(TenantProvisioner $provisioner): void
    {
        $provisioner->syncCatalog();

        $tenant = Tenant::firstOrCreate(
            ['slug' => config('seed.tenant.slug')],
            ['name' => config('seed.tenant.name'), 'status' => 'active'],
        );
        $provisioner->syncSystemRoles($tenant);
        $provisioner->syncDealStages($tenant);

        $email = config('seed.admin.email');
        $password = config('seed.admin.password');

        if (! $email || ! $password) {
            if (! $tenant->users()->exists()) {
                $this->command?->warn('No admin email/password given: no owner account created. Run: php artisan crm:setup');
            }

            return;
        }

        $user = User::firstOrCreate(
            ['email' => strtolower($email)],
            ['name' => config('seed.admin.name'), 'password' => $password],
        );
        $provisioner->addMember($tenant, $user, 'owner');

        $this->command?->info("Owner account ready: {$user->email} in workspace '{$tenant->slug}'.");
    }
}
