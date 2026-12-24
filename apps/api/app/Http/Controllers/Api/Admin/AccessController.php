<?php

namespace App\Http\Controllers\Api\Admin;

use App\Authorization\GrantResolver;
use App\Http\Controllers\Api\ApiController;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Users & Access (ported from identity-service users + authorization-service
 * role admin, doc 06): the workspace's members, their roles and status, and
 * custom roles.
 *
 * No escalation: a caller can only hand out, edit or take away access they
 * hold themselves. Granting a role needs every permission in it; managing a
 * member needs every permission that member's roles give (so an admin cannot
 * demote or deactivate an owner); nobody changes their own roles or status;
 * the last active owner always stays.
 */
class AccessController extends ApiController
{
    // ── Members ───────────────────────────────────────────────────────────

    public function members(Request $request): JsonResponse
    {
        $data = $request->validate([
            'search' => ['nullable', 'string', 'max:100'],
            'status' => ['nullable', Rule::in(['active', 'disabled'])],
        ]);
        $query = User::query()
            ->join('tenant_user', 'tenant_user.user_id', '=', 'users.id')
            ->where('tenant_user.tenant_id', $this->tenantId())
            ->select('users.id', 'users.name', 'users.email', 'tenant_user.status as membership_status', 'tenant_user.created_at as joined_at')
            ->orderBy('users.name');
        if (! empty($data['status'])) {
            $query->where('tenant_user.status', $data['status']);
        }
        $this->applySearch($query, $data['search'] ?? null, ['users.name', 'users.email']);
        $users = $query->limit(500)->get();

        $roles = $this->rolesByUser($users->pluck('id')->all());

        return ApiResponse::ok($users->map(fn (User $u) => $this->presentMember($u, $roles->get($u->id, collect()), $request))->values());
    }

    public function updateMember(Request $request, string $userId): JsonResponse
    {
        $data = $request->validate([
            'roleIds' => ['sometimes', 'array', 'min:1'],
            'roleIds.*' => ['uuid', 'distinct', $this->liveRole()],
            'status' => ['sometimes', Rule::in(['active', 'disabled'])],
        ]);
        $member = $this->member($userId);
        if ($member->id === $request->user()->id) {
            throw new ConflictHttpException('You cannot change your own roles or status. Ask another admin.');
        }
        $this->assertCovers($this->grantKeysOf($member->id), 'You cannot manage a member who has access you do not have.');

        DB::transaction(function () use ($data, $member) {
            $currentRoles = DB::table('user_roles')->where('tenant_id', $this->tenantId())->where('user_id', $member->id)->pluck('role_id')->all();
            $newRoles = $data['roleIds'] ?? $currentRoles;
            $newStatus = $data['status'] ?? $member->membership_status;

            if (isset($data['roleIds'])) {
                $this->assertCovers($this->keysOfRoles($data['roleIds']), 'You cannot grant a role with permissions you do not hold.');
            }
            // The workspace must keep at least one active owner.
            $ownerRole = $this->ownerRoleId();
            $wasOwner = in_array($ownerRole, $currentRoles, true) && $member->membership_status === 'active';
            $staysOwner = in_array($ownerRole, $newRoles, true) && $newStatus === 'active';
            if ($wasOwner && ! $staysOwner && $this->activeOwnerCount() <= 1) {
                throw new ConflictHttpException('The workspace needs at least one active owner.');
            }

            if (isset($data['roleIds'])) {
                DB::table('user_roles')->where('tenant_id', $this->tenantId())->where('user_id', $member->id)->delete();
                DB::table('user_roles')->insert(array_map(fn ($roleId) => [
                    'tenant_id' => $this->tenantId(), 'user_id' => $member->id, 'role_id' => $roleId, 'created_at' => now(), 'updated_at' => now(),
                ], $data['roleIds']));
            }
            if (isset($data['status'])) {
                DB::table('tenant_user')->where('tenant_id', $this->tenantId())->where('user_id', $member->id)->update(['status' => $data['status'], 'updated_at' => now()]);
            }
        });
        $this->audit->record('identity', 'member', $member->id, 'UPDATE', $this->auditMeta($request));
        app(GrantResolver::class)->forgetTenant($this->tenantId());

        $fresh = $this->member($member->id);

        return ApiResponse::ok($this->presentMember($fresh, $this->rolesByUser([$fresh->id])->get($fresh->id, collect()), $request), 'Member updated');
    }

    // ── Roles ─────────────────────────────────────────────────────────────

    public function roles(): JsonResponse
    {
        $roles = Role::where('tenant_id', $this->tenantId())->with('permissions:id,key')->orderByDesc('is_system')->orderBy('name')->get();
        $counts = DB::table('user_roles')
            ->join('tenant_user', fn ($j) => $j->on('tenant_user.user_id', '=', 'user_roles.user_id')->on('tenant_user.tenant_id', '=', 'user_roles.tenant_id'))
            ->where('user_roles.tenant_id', $this->tenantId())
            ->where('tenant_user.status', 'active')
            ->groupBy('user_roles.role_id')
            ->selectRaw('user_roles.role_id, count(*) as n')
            ->pluck('n', 'role_id');

        return ApiResponse::ok($roles->map(fn (Role $r) => $this->presentRole($r, (int) ($counts[$r->id] ?? 0)))->values());
    }

    /** The permission catalog, for the role editor. */
    public function permissions(): JsonResponse
    {
        return ApiResponse::ok(Permission::orderBy('module')->orderBy('key')->get(['key', 'module', 'description'])
            ->map(fn ($p) => ['key' => $p->key, 'module' => $p->module, 'description' => $p->description, 'grantable' => $this->allows($p->key)])->values());
    }

    public function storeRole(Request $request): JsonResponse
    {
        $data = $this->validateRole($request, true);
        $this->assertCovers($data['permissions'], 'You cannot create a role with permissions you do not hold.');

        $role = DB::transaction(function () use ($data) {
            $role = Role::create(['tenant_id' => $this->tenantId(), 'name' => $data['name'], 'slug' => $this->uniqueSlug($data['name']), 'is_system' => false]);
            $role->permissions()->sync(Permission::whereIn('key', $data['permissions'])->pluck('id'));

            return $role;
        });
        $this->audit->record('identity', 'role', $role->id, 'CREATE', ['permissions' => count($data['permissions'])]);

        return ApiResponse::created($this->presentRole($role->load('permissions:id,key'), 0), 'Role created');
    }

    public function updateRole(Request $request, string $id): JsonResponse
    {
        $role = $this->customRole($id);
        $data = $this->validateRole($request, false);
        $this->assertCovers($role->permissions()->pluck('key')->all(), 'You cannot edit a role with permissions you do not hold.');
        if (isset($data['permissions'])) {
            $this->assertCovers($data['permissions'], 'You cannot give a role permissions you do not hold.');
        }

        DB::transaction(function () use ($role, $data) {
            if (isset($data['name'])) {
                $role->update(['name' => $data['name']]);
            }
            if (isset($data['permissions'])) {
                $role->permissions()->sync(Permission::whereIn('key', $data['permissions'])->pluck('id'));
                $role->touch();
            }
        });
        $this->audit->record('identity', 'role', $role->id, 'UPDATE', $this->auditMeta($request));
        app(GrantResolver::class)->forgetTenant($this->tenantId());

        return ApiResponse::ok($this->presentRole($role->fresh()->load('permissions:id,key'), $this->memberCount($role->id)), 'Role updated');
    }

    public function destroyRole(string $id): JsonResponse
    {
        $role = $this->customRole($id);
        $this->assertCovers($role->permissions()->pluck('key')->all(), 'You cannot delete a role with permissions you do not hold.');
        $members = $this->memberCount($role->id);

        // Hard delete: the slug becomes free again and assignments go with it (FK cascade).
        $role->forceDelete();
        $this->audit->record('identity', 'role', $id, 'DELETE', ['members' => $members]);

        return ApiResponse::ok(null, $members ? "Role deleted; {$members} member(s) lost it." : 'Role deleted');
    }

    // ── Helpers ───────────────────────────────────────────────────────────

    /** @return array<string, mixed> */
    private function validateRole(Request $request, bool $creating): array
    {
        $req = $creating ? 'required' : 'sometimes';

        return $request->validate([
            'name' => [$req, 'string', 'min:2', 'max:100'],
            'permissions' => [$req, 'array', 'min:1'],
            'permissions.*' => ['string', 'distinct', Rule::exists('permissions', 'key')],
        ]);
    }

    private function customRole(string $id): Role
    {
        $role = Role::where('tenant_id', $this->tenantId())->find($id) ?? throw new NotFoundHttpException('Role not found');
        if ($role->is_system) {
            throw new ConflictHttpException('System roles are fixed. Create a custom role instead.');
        }

        return $role;
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'role';
        $slug = $base;
        for ($i = 2; Role::withTrashed()->where('tenant_id', $this->tenantId())->where('slug', $slug)->exists(); $i++) {
            $slug = "{$base}-{$i}";
        }

        return $slug;
    }

    private function liveRole(): Exists
    {
        return Rule::exists('roles', 'id')->where('tenant_id', $this->tenantId())->whereNull('deleted_at');
    }

    private function member(string $userId): User
    {
        return User::query()
            ->join('tenant_user', 'tenant_user.user_id', '=', 'users.id')
            ->where('tenant_user.tenant_id', $this->tenantId())
            ->where('users.id', $userId)
            ->select('users.id', 'users.name', 'users.email', 'tenant_user.status as membership_status', 'tenant_user.created_at as joined_at')
            ->first() ?? throw new NotFoundHttpException('Member not found');
    }

    /** @param list<string> $userIds @return Collection<string, Collection<int, object>> */
    private function rolesByUser(array $userIds): Collection
    {
        return DB::table('user_roles')
            ->join('roles', 'roles.id', '=', 'user_roles.role_id')
            ->where('user_roles.tenant_id', $this->tenantId())
            ->whereIn('user_roles.user_id', $userIds)
            ->whereNull('roles.deleted_at')
            ->orderBy('roles.name')
            ->get(['user_roles.user_id', 'roles.id', 'roles.name', 'roles.slug'])
            ->groupBy('user_id');
    }

    /** Every key a member's roles and ALLOW overrides give them. @return list<string> */
    private function grantKeysOf(string $userId): array
    {
        $roleIds = DB::table('user_roles')->where('tenant_id', $this->tenantId())->where('user_id', $userId)->pluck('role_id')->all();
        $allow = DB::table('user_permission_overrides')->where('tenant_id', $this->tenantId())->where('user_id', $userId)->where('effect', 'ALLOW')->pluck('permission_key')->all();

        return array_values(array_unique([...$this->keysOfRoles($roleIds), ...$allow]));
    }

    /** @param list<string> $roleIds @return list<string> */
    private function keysOfRoles(array $roleIds): array
    {
        return DB::table('role_permission')
            ->join('permissions', 'permissions.id', '=', 'role_permission.permission_id')
            ->whereIn('role_permission.role_id', $roleIds)
            ->pluck('permissions.key')->unique()->values()->all();
    }

    /** @param list<string> $keys */
    private function assertCovers(array $keys, string $message): void
    {
        foreach ($keys as $key) {
            if (! $this->allows($key)) {
                throw new AccessDeniedHttpException($message);
            }
        }
    }

    private function ownerRoleId(): ?string
    {
        return Role::where('tenant_id', $this->tenantId())->where('slug', 'owner')->value('id');
    }

    private function activeOwnerCount(): int
    {
        return DB::table('user_roles')
            ->join('tenant_user', fn ($j) => $j->on('tenant_user.user_id', '=', 'user_roles.user_id')->on('tenant_user.tenant_id', '=', 'user_roles.tenant_id'))
            ->where('user_roles.tenant_id', $this->tenantId())
            ->where('user_roles.role_id', $this->ownerRoleId())
            ->where('tenant_user.status', 'active')
            ->count();
    }

    private function memberCount(string $roleId): int
    {
        return DB::table('user_roles')->where('tenant_id', $this->tenantId())->where('role_id', $roleId)->count();
    }

    /** @return array<string, mixed> */
    private function presentMember(User $u, Collection $roles, Request $request): array
    {
        $isYou = $u->id === $request->user()->id;
        $canManage = ! $isYou && collect($this->grantKeysOf($u->id))->every(fn ($k) => $this->allows($k));

        return [
            'id' => $u->id,
            'name' => $u->name,
            'email' => $u->email,
            'status' => $u->membership_status,
            'joinedAt' => $u->joined_at ? Carbon::parse($u->joined_at)->toIso8601String() : null,
            'roles' => $roles->map(fn ($r) => ['id' => $r->id, 'name' => $r->name, 'slug' => $r->slug])->values(),
            'isYou' => $isYou,
            'canManage' => $canManage,
        ];
    }

    /** @return array<string, mixed> */
    private function presentRole(Role $r, int $members): array
    {
        $keys = $r->permissions->pluck('key')->sort()->values();

        return [
            'id' => $r->id,
            'name' => $r->name,
            'slug' => $r->slug,
            'isSystem' => $r->is_system,
            'permissions' => $keys,
            'memberCount' => $members,
            // Can the caller hand this role out? (needs every permission in it)
            'grantable' => $keys->every(fn ($k) => $this->allows($k)),
        ];
    }

    /** Used by InvitationController too. @param list<string> $roleIds */
    public function assertCanGrantRoles(array $roleIds): void
    {
        $this->assertCovers($this->keysOfRoles($roleIds), 'You cannot grant a role with permissions you do not hold.');
    }
}
