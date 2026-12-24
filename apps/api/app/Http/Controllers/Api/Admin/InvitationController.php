<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Api\ApiController;
use App\Models\Invitation;
use App\Models\Role;
use App\Models\User;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Invitations (ported from identity-service InvitationsService).
 *
 * This installation sends no email, so the accept link is returned to the
 * admin who created (or re-sent) the invitation, once, to pass on. Only a
 * SHA-256 of the token is stored. Accounts are global here (one login across
 * workspaces), so an invitee who already has an account accepts with their
 * existing password instead of creating a second one.
 */
class InvitationController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['status' => ['nullable', Rule::in(['pending', 'accepted', 'revoked', 'expired'])]]);
        $rows = Invitation::with('inviter:id,name')->latest()->limit(200)->get();
        if (! empty($data['status'])) {
            $rows = $rows->filter(fn (Invitation $i) => $i->effectiveStatus() === $data['status']);
        }
        $roles = Role::where('tenant_id', $this->tenantId())->pluck('name', 'id');

        return ApiResponse::ok($rows->map(fn (Invitation $i) => $this->present($i, $roles->all()))->values());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'max:254'],
            'roleIds' => ['required', 'array', 'min:1'],
            'roleIds.*' => ['uuid', 'distinct', Rule::exists('roles', 'id')->where('tenant_id', $this->tenantId())->whereNull('deleted_at')],
        ]);
        $email = strtolower(trim($data['email']));
        app(AccessController::class)->assertCanGrantRoles($data['roleIds']);

        $membership = DB::table('tenant_user')->join('users', 'users.id', '=', 'tenant_user.user_id')
            ->where('tenant_user.tenant_id', $this->tenantId())->where('users.email', $email)->value('tenant_user.status');
        if ($membership !== null) {
            throw new ConflictHttpException($membership === 'active'
                ? 'This person is already a member of the workspace.'
                : 'This person is a deactivated member. Reactivate them on the Members tab instead.');
        }
        $pending = Invitation::where('email', $email)->where('status', 'pending')->where('expires_at', '>', now())->exists();
        if ($pending) {
            throw new ConflictHttpException('An invitation is already pending for this email. Re-send it instead.');
        }

        [$token, $hash] = $this->mintToken();
        $invitation = Invitation::create([
            'email' => $email, 'role_ids' => $data['roleIds'], 'token_hash' => $hash, 'status' => 'pending',
            'invited_by' => $request->user()->id, 'expires_at' => now()->addDays(Invitation::TTL_DAYS),
        ]);
        $this->audit->record('identity', 'invitation', $invitation->id, 'CREATE', ['roles' => count($data['roleIds'])]);

        return ApiResponse::created($this->withLink($invitation->load('inviter:id,name'), $token), 'Invitation created');
    }

    /** Fresh token and expiry for a pending (or lapsed) invitation; the old link stops working. */
    public function resend(string $id): JsonResponse
    {
        $invitation = $this->pending($id);
        [$token, $hash] = $this->mintToken();
        $invitation->update(['token_hash' => $hash, 'expires_at' => now()->addDays(Invitation::TTL_DAYS)]);
        $this->audit->record('identity', 'invitation', $invitation->id, 'RESEND');

        return ApiResponse::ok($this->withLink($invitation->load('inviter:id,name'), $token), 'New link created');
    }

    public function destroy(string $id): JsonResponse
    {
        $invitation = $this->pending($id);
        $invitation->update(['status' => 'revoked', 'revoked_at' => now()]);
        $this->audit->record('identity', 'invitation', $invitation->id, 'REVOKE');

        return ApiResponse::ok(null, 'Invitation revoked');
    }

    // ── Public: the invitee, before they can sign in ──────────────────────

    /** What the accept page shows: which workspace, which email, and whether that email already has an account. */
    public function preview(Request $request): JsonResponse
    {
        $invitation = $this->byToken($request->validate(['token' => ['required', 'string', 'max:200']])['token']);

        return ApiResponse::ok([
            'workspace' => ['name' => $invitation->tenant->name, 'slug' => $invitation->tenant->slug],
            'email' => $invitation->email,
            'status' => $invitation->effectiveStatus(),
            'accountExists' => User::where('email', $invitation->email)->exists(),
        ]);
    }

    public function accept(Request $request): JsonResponse
    {
        $data = $request->validate([
            'token' => ['required', 'string', 'max:200'],
            'name' => ['nullable', 'string', 'max:120'],
            'password' => ['required', 'string', 'max:128'],
        ]);

        $result = DB::transaction(function () use ($data) {
            $invitation = Invitation::withoutGlobalScopes()->where('token_hash', hash('sha256', $data['token']))->lockForUpdate()->first();
            $this->assertUsable($invitation);

            $user = User::where('email', $invitation->email)->first();
            if ($user) {
                if (! Hash::check($data['password'], $user->password)) {
                    throw ValidationException::withMessages(['password' => 'That is not the password of the existing account for this email.']);
                }
            } else {
                validator($data, [
                    'name' => ['required', 'string', 'min:2', 'max:120'],
                    'password' => ['required', Password::min(8)->letters()->numbers()],
                ])->validate();
                $user = User::create(['name' => trim($data['name']), 'email' => $invitation->email, 'password' => $data['password']]);
                $user->forceFill(['email_verified_at' => now()])->save();
            }

            $tenant = $invitation->tenant;
            if (DB::table('tenant_user')->where('tenant_id', $tenant->id)->where('user_id', $user->id)->exists()) {
                throw new ConflictHttpException('This account is already a member of the workspace.');
            }
            $tenant->users()->attach($user->id, ['status' => 'active']);
            // Roles deleted since the invitation was sent are skipped; an admin can add others.
            $roleIds = Role::where('tenant_id', $tenant->id)->whereIn('id', $invitation->role_ids)->pluck('id');
            DB::table('user_roles')->insert($roleIds->map(fn ($roleId) => [
                'tenant_id' => $tenant->id, 'user_id' => $user->id, 'role_id' => $roleId, 'created_at' => now(), 'updated_at' => now(),
            ])->all());
            $invitation->update(['status' => 'accepted', 'accepted_at' => now(), 'accepted_user_id' => $user->id]);

            return ['invitation' => $invitation, 'user' => $user, 'tenant' => $tenant];
        });

        $this->audit->record('identity', 'invitation', $result['invitation']->id, 'ACCEPT', [], $result['user']->id, $result['tenant']->id);

        return ApiResponse::ok(['workspace' => $result['tenant']->slug, 'email' => $result['user']->email], 'Invitation accepted. You can sign in now.');
    }

    // ── Helpers ───────────────────────────────────────────────────────────

    /** @return array{0: string, 1: string} plain token, its hash */
    private function mintToken(): array
    {
        $token = Str::random(48);

        return [$token, hash('sha256', $token)];
    }

    private function pending(string $id): Invitation
    {
        $invitation = Invitation::find($id) ?? throw new NotFoundHttpException('Invitation not found');
        if ($invitation->status !== 'pending') {
            throw new ConflictHttpException("This invitation is already {$invitation->status}.");
        }

        return $invitation;
    }

    private function byToken(string $token): Invitation
    {
        return Invitation::withoutGlobalScopes()->with('tenant')->where('token_hash', hash('sha256', $token))->first()
            ?? throw new NotFoundHttpException('This invitation link is not valid.');
    }

    private function assertUsable(?Invitation $invitation): void
    {
        if (! $invitation) {
            throw new NotFoundHttpException('This invitation link is not valid.');
        }
        $message = match ($invitation->effectiveStatus()) {
            'accepted' => 'This invitation has already been used.',
            'revoked' => 'This invitation was withdrawn.',
            'expired' => 'This invitation has expired. Ask for a new one.',
            default => null,
        };
        if ($message) {
            throw new ConflictHttpException($message);
        }
        if (! $invitation->tenant?->isActive()) {
            throw new ConflictHttpException('This workspace is not available.');
        }
    }

    /** @return array<string, mixed> */
    private function withLink(Invitation $i, string $token): array
    {
        $base = config('app.frontend_url');
        $roles = Role::where('tenant_id', $this->tenantId())->pluck('name', 'id')->all();

        return [...$this->present($i, $roles), 'acceptUrl' => $base.'/accept-invite?token='.$token];
    }

    /** @param array<string, string> $roleNames @return array<string, mixed> */
    private function present(Invitation $i, array $roleNames): array
    {
        return [
            'id' => $i->id,
            'email' => $i->email,
            'status' => $i->effectiveStatus(),
            'roles' => collect($i->role_ids)->map(fn ($id) => ['id' => $id, 'name' => $roleNames[$id] ?? '(deleted role)'])->values(),
            'invitedBy' => $i->inviter?->name,
            'createdAt' => $i->created_at?->toIso8601String(),
            'expiresAt' => $i->expires_at->toIso8601String(),
            'acceptedAt' => $i->accepted_at?->toIso8601String(),
        ];
    }
}
