<?php

namespace App\Http\Middleware;

use App\Models\Tenant;
use App\Support\ApiResponse;
use App\Tenancy\CurrentTenant;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Resolves the request's tenant from the access token it was issued for
 * (never from a client-supplied header) and re-checks, on every request, that
 * the tenant is active and the user is still an active member of it.
 */
class ResolveTenant
{
    public function __construct(private readonly CurrentTenant $current) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $tenantId = $user?->currentAccessToken()?->tenant_id;

        if (! $user || ! $tenantId) {
            return ApiResponse::error('Missing or invalid access token', 401, 'UNAUTHENTICATED');
        }

        $tenant = Tenant::query()
            ->whereKey($tenantId)
            ->whereHas('users', fn ($q) => $q->whereKey($user->getKey())->where('tenant_user.status', 'active'))
            ->first();

        if (! $tenant || ! $tenant->isActive()) {
            return ApiResponse::error('Tenant access is not available for this account', 403, 'TENANT_FORBIDDEN');
        }

        $this->current->set($tenant);

        return $next($request);
    }
}
