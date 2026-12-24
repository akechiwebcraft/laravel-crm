<?php

namespace App\Http\Middleware;

use App\Support\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Deny-by-default. Every API route must declare exactly how it is
 * authorized: `permission:<key>`, `authenticated` (any signed-in tenant
 * member, the handler scopes to the caller itself) or `public`. A route with
 * none of them is a bug, not an open endpoint, so it is rejected with 403.
 */
class EnsureRouteIsAnnotated
{
    public function handle(Request $request, Closure $next): Response
    {
        $route = $request->route();
        $middleware = $route ? $route->gatherMiddleware() : [];

        foreach ($middleware as $name) {
            if (! is_string($name)) {
                continue;
            }
            if ($name === 'public' || $name === 'authenticated' || str_starts_with($name, 'permission:')) {
                return $next($request);
            }
        }

        return ApiResponse::error('Route has no authorization annotation', 403, 'FORBIDDEN');
    }
}
