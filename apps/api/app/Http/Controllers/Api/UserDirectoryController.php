<?php

namespace App\Http\Controllers\Api;

use App\Models\User;
use App\Support\ApiResponse;
use App\Tenancy\CurrentTenant;
use Illuminate\Http\JsonResponse;

/**
 * GET /users — active members of the caller's tenant (id, name, email) for
 * assignee/owner/member pickers. Nothing beyond the caller's own tenant.
 */
class UserDirectoryController
{
    public function __invoke(CurrentTenant $tenant): JsonResponse
    {
        $users = User::query()
            ->whereHas('tenants', fn ($q) => $q->whereKey($tenant->id())->where('tenant_user.status', 'active'))
            ->orderBy('name')
            ->limit(500)
            ->get(['id', 'name', 'email']);

        return ApiResponse::ok($users->map(fn (User $u) => ['id' => $u->id, 'name' => $u->name, 'email' => $u->email])->values());
    }
}
