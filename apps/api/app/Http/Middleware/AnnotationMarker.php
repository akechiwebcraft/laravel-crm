<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * No-op middleware behind the `public` and `authenticated` aliases. It exists
 * only so EnsureRouteIsAnnotated can see the route's declared access rule.
 * (`authenticated` routes still get `auth:sanctum` + `tenant` applied.)
 */
class AnnotationMarker
{
    public function handle(Request $request, Closure $next): Response
    {
        return $next($request);
    }
}
