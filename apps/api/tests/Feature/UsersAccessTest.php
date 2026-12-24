<?php

namespace Tests\Feature;

use App\Models\Role;
use App\Models\User;
use App\Models\UserPermissionOverride;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class UsersAccessTest extends TestCase
{
    use RefreshDatabase;

    private function roleId(string $tenantId, string $slug): string
    {
        return Role::where('tenant_id', $tenantId)->where('slug', $slug)->value('id');
    }

    private function tokenFrom(string $acceptUrl): string
    {
        parse_str((string) parse_url($acceptUrl, PHP_URL_QUERY), $q);

        return $q['token'];
    }

    public function test_an_admin_invites_and_the_invitee_creates_an_account_and_signs_in(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $this->actingInTenant($admin, $tenant);
        $memberRole = $this->roleId($tenant->id, 'member');

        $res = $this->postJson('/api/v1/admin/invitations', ['email' => ' New@Example.test ', 'roleIds' => [$memberRole]])->assertCreated()
            ->assertJsonPath('data.email', 'new@example.test')
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.roles.0.name', 'Member');
        $token = $this->tokenFrom($res->json('data.acceptUrl'));
        $this->assertStringStartsWith(config('app.frontend_url').'/accept-invite?token=', $res->json('data.acceptUrl'));
        $this->assertDatabaseMissing('invitations', ['token_hash' => $token]); // only the hash is stored

        // One pending invitation per email; an admin cannot hand out the owner role.
        $this->postJson('/api/v1/admin/invitations', ['email' => 'new@example.test', 'roleIds' => [$memberRole]])->assertStatus(409);
        $this->postJson('/api/v1/admin/invitations', ['email' => 'boss@example.test', 'roleIds' => [$this->roleId($tenant->id, 'owner')]])->assertForbidden();
        $this->postJson('/api/v1/admin/invitations', ['email' => $admin->email, 'roleIds' => [$memberRole]])->assertStatus(409);

        // The invitee, signed out.
        $this->app['auth']->forgetGuards();
        $this->withHeaders(['Authorization' => ''])->postJson('/api/v1/invitations/preview', ['token' => $token])->assertOk()
            ->assertJsonPath('data.workspace.slug', 'acme')
            ->assertJsonPath('data.accountExists', false);
        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'password' => 'short'])->assertUnprocessable();
        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'name' => 'Nia New', 'password' => 'long-enough-1'])->assertOk()
            ->assertJsonPath('data.workspace', 'acme');
        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'name' => 'Nia New', 'password' => 'long-enough-1'])->assertStatus(409);

        $login = $this->postJson('/api/v1/auth/login', ['tenant' => 'acme', 'email' => 'new@example.test', 'password' => 'long-enough-1'])->assertOk();
        $this->assertSame(['member'], $login->json('data.roles'));
        $this->assertDatabaseHas('invitations', ['email' => 'new@example.test', 'status' => 'accepted']);
    }

    public function test_an_existing_account_joins_with_its_own_password_and_links_can_be_reissued_or_revoked(): void
    {
        $acme = $this->makeTenant();
        $globex = $this->makeTenant('globex');
        $owner = $this->makeMember($acme, 'owner');
        $elsewhere = $this->makeMember($globex, 'member', ['email' => 'sam@example.test', 'password' => 'sams-password-9']);
        $this->actingInTenant($owner, $acme);
        $viewer = $this->roleId($acme->id, 'viewer');

        $first = $this->postJson('/api/v1/admin/invitations', ['email' => 'sam@example.test', 'roleIds' => [$viewer]])->assertCreated();
        $id = $first->json('data.id');
        $resent = $this->postJson("/api/v1/admin/invitations/{$id}/resend")->assertOk();
        $old = $this->tokenFrom($first->json('data.acceptUrl'));
        $new = $this->tokenFrom($resent->json('data.acceptUrl'));

        $this->postJson('/api/v1/invitations/preview', ['token' => $old])->assertNotFound();
        $this->postJson('/api/v1/invitations/preview', ['token' => $new])->assertJsonPath('data.accountExists', true);
        $this->postJson('/api/v1/invitations/accept', ['token' => $new, 'password' => 'not-sams'])->assertUnprocessable()->assertJsonPath('errors.0.field', 'password');
        $this->postJson('/api/v1/invitations/accept', ['token' => $new, 'password' => 'sams-password-9'])->assertOk();
        $this->assertSame(1, User::where('email', 'sam@example.test')->count());
        $this->postJson('/api/v1/auth/login', ['tenant' => 'acme', 'email' => 'sam@example.test', 'password' => 'sams-password-9'])->assertOk()->assertJsonPath('data.roles', ['viewer']);
        $this->postJson('/api/v1/auth/login', ['tenant' => 'globex', 'email' => 'sam@example.test', 'password' => 'sams-password-9'])->assertOk();

        // Revoke; another workspace's admin sees none of it.
        $this->actingInTenant($owner, $acme);
        $other = $this->postJson('/api/v1/admin/invitations', ['email' => 'kim@example.test', 'roleIds' => [$viewer]])->assertCreated();
        $this->deleteJson('/api/v1/admin/invitations/'.$other->json('data.id'))->assertOk();
        $this->postJson('/api/v1/invitations/accept', ['token' => $this->tokenFrom($other->json('data.acceptUrl')), 'name' => 'Kim', 'password' => 'kims-password-1'])->assertStatus(409);

        $globexOwner = $this->makeMember($globex, 'owner');
        $this->actingInTenant($globexOwner, $globex);
        $this->getJson('/api/v1/admin/invitations')->assertOk()->assertJsonCount(0, 'data');
        $this->deleteJson('/api/v1/admin/invitations/'.$other->json('data.id'))->assertNotFound();
        $this->assertNotNull($elsewhere);
    }

    public function test_members_can_be_re_roled_and_deactivated_without_escalation(): void
    {
        $tenant = $this->makeTenant();
        $owner = $this->makeMember($tenant, 'owner');
        $admin = $this->makeMember($tenant, 'admin');
        $member = $this->makeMember($tenant, 'member');
        $viewer = $this->makeMember($tenant, 'viewer');

        $this->actingInTenant($viewer, $tenant);
        $this->getJson('/api/v1/admin/members')->assertForbidden();

        $this->actingInTenant($admin, $tenant);
        $list = $this->getJson('/api/v1/admin/members')->assertOk()->assertJsonCount(4, 'data');
        $rows = collect($list->json('data'))->keyBy('id');
        $this->assertFalse($rows[$owner->id]['canManage']);
        $this->assertTrue($rows[$member->id]['canManage']);
        $this->assertTrue($rows[$admin->id]['isYou']);

        // Not the owner, not yourself, never the owner role.
        $this->patchJson("/api/v1/admin/members/{$owner->id}", ['status' => 'disabled'])->assertForbidden();
        $this->patchJson("/api/v1/admin/members/{$admin->id}", ['roleIds' => [$this->roleId($tenant->id, 'viewer')]])->assertStatus(409);
        $this->patchJson("/api/v1/admin/members/{$member->id}", ['roleIds' => [$this->roleId($tenant->id, 'owner')]])->assertForbidden();

        // Demote a member to viewer: takes effect on their next request.
        $this->patchJson("/api/v1/admin/members/{$member->id}", ['roleIds' => [$this->roleId($tenant->id, 'viewer')]])->assertOk()
            ->assertJsonPath('data.roles.0.slug', 'viewer');
        $this->actingInTenant($member, $tenant);
        $this->postJson('/api/v1/crm/leads', ['firstName' => 'A', 'lastName' => 'B'])->assertForbidden();

        // Deactivate: their existing token stops working.
        $this->actingInTenant($admin, $tenant);
        $this->patchJson("/api/v1/admin/members/{$member->id}", ['status' => 'disabled'])->assertOk()->assertJsonPath('data.status', 'disabled');
        $this->actingInTenant($member, $tenant);
        $this->getJson('/api/v1/auth/me')->assertForbidden();
        $this->postJson('/api/v1/auth/login', ['tenant' => 'acme', 'email' => $member->email, 'password' => 'password'])->assertForbidden();

        // The last active owner always stays, even for a caller holding everything.
        $super = $this->makeMember($tenant, 'viewer');
        UserPermissionOverride::create(['tenant_id' => $tenant->id, 'user_id' => $super->id, 'permission_key' => '*', 'effect' => 'ALLOW']);
        $this->actingInTenant($super, $tenant);
        $this->patchJson("/api/v1/admin/members/{$owner->id}", ['status' => 'disabled'])->assertStatus(409);
        $this->patchJson("/api/v1/admin/members/{$owner->id}", ['roleIds' => [$this->roleId($tenant->id, 'admin')]])->assertStatus(409);
        $this->assertDatabaseHas('audit_logs', ['module' => 'identity', 'entity_id' => $member->id, 'action' => 'UPDATE']);
    }

    public function test_custom_roles_are_created_assigned_and_deleted_but_system_roles_are_fixed(): void
    {
        $tenant = $this->makeTenant();
        $admin = $this->makeMember($tenant, 'admin');
        $member = $this->makeMember($tenant, 'member');
        $this->actingInTenant($admin, $tenant);

        $this->getJson('/api/v1/admin/permissions')->assertOk();
        $this->postJson('/api/v1/admin/roles', ['name' => 'Everything', 'permissions' => ['*']])->assertForbidden();
        $role = $this->postJson('/api/v1/admin/roles', ['name' => 'Lead desk', 'permissions' => ['crm.lead.read', 'crm.lead.delete']])->assertCreated()
            ->assertJsonPath('data.slug', 'lead-desk')
            ->assertJsonPath('data.isSystem', false)
            ->json('data');
        $this->postJson('/api/v1/admin/roles', ['name' => 'Lead desk', 'permissions' => ['crm.lead.read']])->assertCreated()->assertJsonPath('data.slug', 'lead-desk-2');

        $this->patchJson("/api/v1/admin/roles/{$this->roleId($tenant->id, 'member')}", ['name' => 'Renamed'])->assertStatus(409);
        $this->patchJson("/api/v1/admin/roles/{$role['id']}", ['permissions' => ['crm.lead.read']])->assertOk()->assertJsonPath('data.permissions', ['crm.lead.read']);

        $this->patchJson("/api/v1/admin/members/{$member->id}", ['roleIds' => [$role['id']]])->assertOk();
        $roles = collect($this->getJson('/api/v1/admin/roles')->json('data'))->keyBy('slug');
        $this->assertSame(1, $roles['lead-desk']['memberCount']);
        $this->assertFalse($roles['owner']['grantable']);

        $this->deleteJson("/api/v1/admin/roles/{$role['id']}")->assertOk();
        $this->assertDatabaseMissing('user_roles', ['user_id' => $member->id, 'role_id' => $role['id']]);
        $this->deleteJson("/api/v1/admin/roles/{$this->roleId($tenant->id, 'viewer')}")->assertStatus(409);
    }

    public function test_changing_your_password_signs_out_your_other_sessions(): void
    {
        $tenant = $this->makeTenant();
        $user = $this->makeMember($tenant, 'member', ['password' => 'old-password-1']);
        $other = $user->createToken('other');
        $other->accessToken->forceFill(['tenant_id' => $tenant->id])->save();
        $this->actingInTenant($user, $tenant);

        $this->postJson('/api/v1/auth/password', ['currentPassword' => 'wrong', 'password' => 'new-password-2', 'password_confirmation' => 'new-password-2'])
            ->assertUnprocessable()->assertJsonPath('errors.0.field', 'currentPassword');
        $this->postJson('/api/v1/auth/password', ['currentPassword' => 'old-password-1', 'password' => 'new-password-2', 'password_confirmation' => 'nope'])->assertUnprocessable();
        $this->postJson('/api/v1/auth/password', ['currentPassword' => 'old-password-1', 'password' => 'new-password-2', 'password_confirmation' => 'new-password-2'])->assertOk();

        $this->assertTrue(Hash::check('new-password-2', $user->fresh()->password));
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $other->accessToken->id]);
        $this->getJson('/api/v1/auth/me')->assertOk();
    }
}
