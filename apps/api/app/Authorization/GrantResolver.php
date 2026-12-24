<?php

namespace App\Authorization;

use App\Models\TenantModule;
use App\Models\UserPermissionOverride;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * Ported from apps/web/src/server/authorization/grants.ts.
 *
 * Resolution order: a DENY override beats everything; role grants and ALLOW
 * overrides are additive; anything not granted is denied. Delegations from
 * the Node version are not ported yet.
 *
 * Results are memoised for the lifetime of the request only, so a role change
 * takes effect on the very next request.
 *
 * Two further limits apply on top: a module the workspace switched off takes
 * its permissions away from everyone (ModuleRegistry), and a request made with
 * an API key is limited to that key's scopes.
 */
final class GrantResolver
{
    /** @var array<string, array{roles: list<string>, permissions: list<string>}> */
    private array $memo = [];

    /** @var array<string, list<string>> active DENY patterns per tenant|user */
    private array $deny = [];

    /** @var array<string, list<string>> switched-off permission prefixes per tenant */
    private array $disabled = [];

    /**
     * @return array{roles: list<string>, permissions: list<string>}
     */
    public function resolve(string $userId, string $tenantId): array
    {
        $memoKey = $tenantId.'|'.$userId;
        if (isset($this->memo[$memoKey])) {
            return $this->memo[$memoKey];
        }

        $roles = DB::table('user_roles')
            ->join('roles', 'roles.id', '=', 'user_roles.role_id')
            ->where('user_roles.tenant_id', $tenantId)
            ->where('user_roles.user_id', $userId)
            ->whereNull('roles.deleted_at')
            ->orderBy('roles.slug')
            ->pluck('roles.slug', 'roles.id');

        $roleKeys = DB::table('role_permission')
            ->join('permissions', 'permissions.id', '=', 'role_permission.permission_id')
            ->whereIn('role_permission.role_id', $roles->keys())
            ->pluck('permissions.key')
            ->all();

        $overrides = UserPermissionOverride::query()
            ->where('tenant_id', $tenantId)
            ->where('user_id', $userId)
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->get(['permission_key', 'effect']);

        $allow = $overrides->where('effect', 'ALLOW')->pluck('permission_key')->all();
        $deny = $overrides->where('effect', 'DENY')->pluck('permission_key')->all();
        $this->deny[$memoKey] = $deny;

        $blocked = $this->disabledPrefixes($tenantId);
        $permissions = collect(array_merge($roleKeys, $allow))
            ->unique()
            ->reject(fn (string $key) => PermissionMatcher::any($deny, $key) || ModuleRegistry::blocked($blocked, $key))
            ->sort()
            ->values()
            ->all();

        return $this->memo[$memoKey] = [
            'roles' => $roles->values()->all(),
            'permissions' => $permissions,
        ];
    }

    /**
     * DENY overrides are applied to the resolved list above, but a deny on a
     * specific key must also win against a broader wildcard grant
     * (`crm.*` granted, `crm.lead.delete` denied), so the check re-applies them.
     */
    public function can(string $userId, string $tenantId, string $permission): bool
    {
        $grants = $this->resolve($userId, $tenantId);

        if (ModuleRegistry::blocked($this->disabledPrefixes($tenantId), $permission)) {
            return false;
        }
        $scopes = $this->keyScopes($userId);
        if ($scopes !== null && ! PermissionMatcher::any($scopes, $permission)) {
            return false;
        }

        return PermissionMatcher::any($grants['permissions'], $permission)
            && ! PermissionMatcher::any($this->deny[$tenantId.'|'.$userId], $permission);
    }

    /** Permission prefixes of the modules this workspace switched off. @return list<string> */
    public function disabledPrefixes(string $tenantId): array
    {
        return $this->disabled[$tenantId] ??= ModuleRegistry::prefixes(
            TenantModule::withoutGlobalScopes()->where('tenant_id', $tenantId)->where('enabled', false)->pluck('module')->all()
        );
    }

    /** @return list<string> */
    public function disabledModules(string $tenantId): array
    {
        return TenantModule::withoutGlobalScopes()->where('tenant_id', $tenantId)->where('enabled', false)->pluck('module')->all();
    }

    /** Forget memoised switches (after an admin changes them mid-request). */
    public function forgetTenant(string $tenantId): void
    {
        unset($this->disabled[$tenantId]);
        foreach (array_keys($this->memo) as $k) {
            if (str_starts_with($k, $tenantId.'|')) {
                unset($this->memo[$k]);
            }
        }
    }

    /** The scopes of the API key this request authenticated with, or null for a normal sign-in. @return list<string>|null */
    private function keyScopes(string $userId): ?array
    {
        $user = auth()->user();
        $token = $user?->getKey() === $userId ? $user->currentAccessToken() : null;
        if (! $token instanceof PersonalAccessToken || ! str_starts_with((string) $token->name, 'api:')) {
            return null;
        }

        return array_values(array_filter((array) $token->abilities, fn ($a) => $a !== '*'));
    }
}
