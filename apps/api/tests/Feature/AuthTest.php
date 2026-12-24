<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_returns_tenant_bound_token_and_permissions(): void
    {
        $tenant = $this->makeTenant();
        $user = $this->makeMember($tenant, 'member', ['email' => 'ada@example.test', 'password' => 'correct-horse']);

        $res = $this->postJson('/api/v1/auth/login', ['tenant' => 'acme', 'email' => 'ADA@example.test', 'password' => 'correct-horse']);

        $res->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.user.id', $user->id)
            ->assertJsonPath('data.tenant.slug', 'acme')
            ->assertJsonPath('data.roles', ['member']);
        $this->assertContains('crm.lead.read', $res->json('data.permissions'));
        $this->assertNotContains('crm.lead.delete', $res->json('data.permissions'));

        $this->withToken($res->json('data.token'))
            ->getJson('/api/v1/auth/me')
            ->assertOk()
            ->assertJsonPath('data.tenant.id', $tenant->id);

        $this->assertDatabaseHas('audit_logs', ['action' => 'LOGIN', 'user_id' => $user->id, 'tenant_id' => $tenant->id]);
    }

    public function test_wrong_password_and_unknown_email_get_the_same_error(): void
    {
        $tenant = $this->makeTenant();
        $this->makeMember($tenant, 'member', ['email' => 'ada@example.test', 'password' => 'correct-horse']);

        foreach ([['ada@example.test', 'wrong'], ['nobody@example.test', 'wrong']] as [$email, $password]) {
            $this->postJson('/api/v1/auth/login', ['tenant' => 'acme', 'email' => $email, 'password' => $password])
                ->assertStatus(401)
                ->assertJsonPath('success', false)
                ->assertJsonPath('errors.0.code', 'INVALID_CREDENTIALS');
        }
    }

    public function test_login_is_refused_without_an_active_membership(): void
    {
        $tenant = $this->makeTenant();
        $this->makeMember($tenant, 'member', ['email' => 'ada@example.test', 'password' => 'correct-horse']);
        $tenant->update(['status' => 'suspended']);

        $this->postJson('/api/v1/auth/login', ['tenant' => 'acme', 'email' => 'ada@example.test', 'password' => 'correct-horse'])
            ->assertStatus(403)
            ->assertJsonPath('errors.0.code', 'TENANT_FORBIDDEN');
    }

    public function test_suspending_a_tenant_cuts_off_existing_tokens(): void
    {
        $tenant = $this->makeTenant();
        $user = $this->makeMember($tenant);
        $this->actingInTenant($user, $tenant)->getJson('/api/v1/auth/me')->assertOk();

        $tenant->update(['status' => 'suspended']);

        $this->actingInTenant($user, $tenant)->getJson('/api/v1/auth/me')->assertStatus(403);
    }

    public function test_logout_revokes_the_token(): void
    {
        $tenant = $this->makeTenant();
        $user = $this->makeMember($tenant);
        $token = $this->postJson('/api/v1/auth/login', ['tenant' => 'acme', 'email' => $user->email, 'password' => 'password'])->json('data.token');

        $this->withToken($token)->postJson('/api/v1/auth/logout')->assertOk();
        $this->app['auth']->forgetGuards();

        $this->withToken($token)->getJson('/api/v1/auth/me')
            ->assertStatus(401)
            ->assertJsonPath('errors.0.code', 'UNAUTHENTICATED');
    }

    public function test_the_workspace_is_required_and_must_be_the_users_own(): void
    {
        $tenant = $this->makeTenant();
        $this->makeMember($tenant, 'member', ['email' => 'ada@example.test', 'password' => 'correct-horse']);
        $this->makeTenant('globex');

        $this->postJson('/api/v1/auth/login', ['email' => 'ada@example.test', 'password' => 'correct-horse'])
            ->assertStatus(422)->assertJsonPath('errors.0.field', 'tenant');
        $this->postJson('/api/v1/auth/login', ['tenant' => 'globex', 'email' => 'ada@example.test', 'password' => 'correct-horse'])
            ->assertStatus(403)->assertJsonPath('errors.0.code', 'TENANT_FORBIDDEN');
        $this->postJson('/api/v1/auth/login', ['tenant' => ' ACME ', 'email' => 'ada@example.test', 'password' => 'correct-horse'])
            ->assertOk()->assertJsonPath('data.tenant.slug', 'acme');
    }

    public function test_validation_errors_use_the_envelope(): void
    {
        $this->postJson('/api/v1/auth/login', ['email' => 'not-an-email'])
            ->assertStatus(422)
            ->assertJsonPath('success', false)
            ->assertJsonPath('data', null)
            ->assertJsonStructure(['errors' => [['code', 'field', 'message']], 'meta']);
    }

    public function test_every_api_route_declares_an_access_rule(): void
    {
        $unannotated = collect(Route::getRoutes()->getRoutes())
            ->filter(fn ($route) => str_starts_with($route->uri(), 'api/'))
            ->reject(fn ($route) => collect($route->gatherMiddleware())->contains(
                fn ($m) => is_string($m) && ($m === 'public' || $m === 'authenticated' || str_starts_with($m, 'permission:'))
            ))
            ->map(fn ($route) => implode('|', $route->methods()).' '.$route->uri())
            ->values()
            ->all();

        $this->assertSame([], $unannotated, 'Routes without permission/authenticated/public: '.implode(', ', $unannotated));
    }

    public function test_an_unannotated_route_is_denied(): void
    {
        Route::middleware('api')->get('api/v1/_probe', fn () => 'open');

        $this->getJson('/api/v1/_probe')->assertStatus(403)->assertJsonPath('errors.0.code', 'FORBIDDEN');
    }
}
