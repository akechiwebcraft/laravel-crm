<?php

namespace App\Http\Controllers\Api;

use App\Audit\AuditLogger;
use App\Authorization\GrantResolver;
use App\Http\Controllers\Controller;
use App\Models\Tenant;
use App\Models\User;
use App\Support\ApiResponse;
use App\Tenancy\CurrentTenant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    /**
     * POST /api/v1/auth/login — workspace slug + email + password.
     * Issues a Sanctum bearer token bound to one tenant.
     */
    public function login(Request $request, AuditLogger $audit, GrantResolver $grants): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email'],
            'password' => ['required', 'string'],
            'tenant' => ['required', 'string', 'max:100'],
        ]);

        $user = User::where('email', strtolower($data['email']))->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            $audit->record('auth', 'auth.session', $user?->getKey(), 'LOGIN_FAILED', ['email' => strtolower($data['email'])]);

            // Same message for unknown email and wrong password.
            return ApiResponse::error('Invalid email or password', 401, 'INVALID_CREDENTIALS');
        }

        $memberships = $user->tenants()
            ->wherePivot('status', 'active')
            ->where('tenants.status', 'active')
            ->orderBy('tenants.name')
            ->get();

        /** @var Tenant|null $tenant */
        // The workspace by slug, or by id (the original CRM's sign-in also takes one).
        $wanted = strtolower(trim($data['tenant']));
        $tenant = $memberships->first(fn (Tenant $t) => $t->slug === $wanted || strtolower((string) $t->id) === $wanted);

        if (! $tenant) {
            return ApiResponse::error('This account has no access to the requested workspace', 403, 'TENANT_FORBIDDEN');
        }

        $expiresAt = now()->addMinutes((int) config('sanctum.session_minutes', 480));
        $newToken = $user->createToken('web', ['*'], $expiresAt);
        $newToken->accessToken->forceFill(['tenant_id' => $tenant->id])->save();

        $audit->record('auth', 'auth.session', $user->getKey(), 'LOGIN', [], $user->getKey(), $tenant->id);

        return ApiResponse::ok([
            'token' => $newToken->plainTextToken,
            'expiresAt' => $expiresAt->toIso8601String(),
            ...$this->sessionPayload($user, $tenant, $grants),
            'tenants' => $memberships->map(fn (Tenant $t) => ['id' => $t->id, 'name' => $t->name, 'slug' => $t->slug])->values(),
        ], 'Signed in');
    }

    /** GET /api/v1/auth/me — the caller's user, tenant, roles and permissions. */
    public function me(Request $request, CurrentTenant $tenant, GrantResolver $grants): JsonResponse
    {
        return ApiResponse::ok($this->sessionPayload($request->user(), $tenant->get(), $grants));
    }

    /** POST /api/v1/auth/logout — revokes the token used for this request. */
    public function logout(Request $request, AuditLogger $audit): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();
        $audit->record('auth', 'auth.session', $request->user()->getKey(), 'LOGOUT');

        return ApiResponse::ok(null, 'Signed out');
    }

    /**
     * POST /api/v1/auth/password — change your own password. Every other
     * session of the account (in any workspace) is signed out; this one stays.
     */
    public function changePassword(Request $request, AuditLogger $audit): JsonResponse
    {
        $data = $request->validate([
            'currentPassword' => ['required', 'string'],
            'password' => ['required', 'string', 'max:128', 'confirmed', 'different:currentPassword', Password::min(8)->letters()->numbers()],
        ]);
        $user = $request->user();
        if (! Hash::check($data['currentPassword'], $user->password)) {
            throw ValidationException::withMessages(['currentPassword' => 'Your current password is not correct.']);
        }

        $user->update(['password' => $data['password']]);
        $current = $user->currentAccessToken()->getKey();
        // Sign-in sessions only; API keys keep working.
        $user->tokens()->whereKeyNot($current)->where('name', 'not like', 'api:%')->delete();
        $audit->record('auth', 'auth.session', $user->getKey(), 'PASSWORD_CHANGED');

        return ApiResponse::ok(null, 'Password changed. Other sessions were signed out.');
    }

    /**
     * Permissions here are for UI display only; every API route re-checks
     * them server-side.
     *
     * @return array<string, mixed>
     */
    private function sessionPayload(User $user, Tenant $tenant, GrantResolver $grants): array
    {
        $resolved = $grants->resolve($user->getKey(), $tenant->id);

        return [
            'user' => ['id' => $user->id, 'name' => $user->name, 'email' => $user->email],
            'tenant' => ['id' => $tenant->id, 'name' => $tenant->name, 'slug' => $tenant->slug],
            'roles' => $resolved['roles'],
            'permissions' => $resolved['permissions'],
            // Switched-off modules: the UI hides them even for a '*' grant.
            'disabledPrefixes' => $grants->disabledPrefixes($tenant->id),
        ];
    }
}
