<?php

namespace App\Tenancy;

use App\Models\Tenant;

/**
 * Request-scoped holder for the tenant resolved from the caller's access
 * token. Bound as a scoped singleton, so it resets between requests (and
 * between Octane/queue jobs).
 */
final class CurrentTenant
{
    private ?Tenant $tenant = null;

    public function set(?Tenant $tenant): void
    {
        $this->tenant = $tenant;
    }

    public function get(): ?Tenant
    {
        return $this->tenant;
    }

    public function id(): ?string
    {
        return $this->tenant?->id;
    }
}
