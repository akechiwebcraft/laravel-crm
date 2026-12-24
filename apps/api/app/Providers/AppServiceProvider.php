<?php

namespace App\Providers;

use App\Assistant\ChatModel;
use App\Assistant\ClaudeChatModel;
use App\Authorization\GrantResolver;
use App\Database\ShortIndexBlueprint;
use App\Support\Notifier;
use App\Tenancy\CurrentTenant;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Request-scoped: reset between requests, never shared across tenants.
        $this->app->scoped(CurrentTenant::class);
        $this->app->scoped(GrantResolver::class);

        // Index names that fit MySQL's 64 / Postgres's 63 character limit.
        $this->app->bind(Blueprint::class, ShortIndexBlueprint::class);

        if (filled(config('services.anthropic.key'))) {
            $this->app->singleton(ChatModel::class, fn () => new ClaudeChatModel(
                (string) config('services.anthropic.key'),
                (string) config('services.anthropic.model'),
            ));
        }
    }

    public function boot(): void
    {
        Notifier::register();

        // Stricter limit on credential endpoints, keyed by email + IP.
        // Accepting an invitation checks a password for existing accounts, so it is throttled like login.
        RateLimiter::for('invite-accept', fn (Request $request) => Limit::perMinute(10)->by($request->ip()));

        RateLimiter::for('login', function (Request $request) {
            return Limit::perMinute(5)->by(strtolower((string) $request->input('email')).'|'.$request->ip());
        });
    }
}
