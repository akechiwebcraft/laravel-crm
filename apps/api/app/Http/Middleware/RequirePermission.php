<?php

namespace App\Http\Middleware;

use App\Audit\AuditLogger;
use App\Authorization\GrantResolver;
use App\Support\ApiResponse;
use App\Tenancy\CurrentTenant;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * `permission:crm.lead.read` — server-side permission enforcement. Must run
 * after `auth:sanctum` and `tenant`. Every denial is audited.
 */
class RequirePermission
{
    public function __construct(
        private readonly GrantResolver $grants,
        private readonly CurrentTenant $tenant,
        private readonly AuditLogger $audit,
    ) {}

    public function handle(Request $request, Closure $next, string $permission): Response
    {
        $user = $request->user();
        $tenantId = $this->tenant->id();

        if (! $user || ! $tenantId) {
            return ApiResponse::error('Missing or invalid access token', 401, 'UNAUTHENTICATED');
        }

        if (! $this->grants->can($user->getKey(), $tenantId, $permission)) {
            $this->audit->record('authorization', 'authorization.decision', $user->getKey(), 'ACCESS_DENIED', [
                'method' => $request->method(),
                'path' => $request->path(),
                'permission' => $permission,
            ]);

            return ApiResponse::error("Missing required permission: {$permission}", 403, 'FORBIDDEN');
        }

        return $next($request);
    }
}
