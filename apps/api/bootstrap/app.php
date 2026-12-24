<?php

use App\Http\Middleware\AnnotationMarker;
use App\Http\Middleware\EnsureRouteIsAnnotated;
use App\Http\Middleware\RequirePermission;
use App\Http\Middleware\ResolveTenant;
use App\Support\ApiResponse;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Auth\Middleware\Authenticate;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\Request;
use Illuminate\Support\Env;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

// XAMPP on Windows runs PHP as threads inside one Apache process, and putenv()
// writes the process-wide environment that every thread shares. Two requests
// loading .env at once then race, and one of them can come up with no .env at
// all (it fell back to the sqlite default and rejected valid tokens with 401).
// Without putenv, each request keeps its .env values in its own $_ENV and
// $_SERVER, which is what env() reads.
Env::disablePutenv();

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
        apiPrefix: 'api/v1',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'tenant' => ResolveTenant::class,
            'permission' => RequirePermission::class,
            'public' => AnnotationMarker::class,
            'authenticated' => AnnotationMarker::class,
        ]);

        // Deny-by-default: every API route must declare its access rule.
        $middleware->api(prepend: [EnsureRouteIsAnnotated::class]);

        // auth:sanctum -> tenant -> permission, whatever order a route lists them.
        $middleware->appendToPriorityList(Authenticate::class, ResolveTenant::class);
        $middleware->appendToPriorityList(ResolveTenant::class, RequirePermission::class);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        // Every API error leaves in the standard envelope.
        $exceptions->render(function (Throwable $e, Request $request) {
            if (! $request->is('api/*')) {
                return null;
            }

            return match (true) {
                $e instanceof ValidationException => ApiResponse::error(
                    'The given data was invalid.',
                    422,
                    'VALIDATION_FAILED',
                    collect($e->errors())->flatMap(fn (array $messages, string $field) => array_map(
                        fn (string $message) => ['code' => 'VALIDATION_FAILED', 'field' => $field, 'message' => $message],
                        $messages,
                    ))->values()->all(),
                ),
                $e instanceof AuthenticationException => ApiResponse::error('Missing or invalid access token', 401, 'UNAUTHENTICATED'),
                $e instanceof AuthorizationException => ApiResponse::error($e->getMessage() ?: 'Forbidden', 403, 'FORBIDDEN'),
                $e instanceof ModelNotFoundException,
                $e instanceof NotFoundHttpException => ApiResponse::error('Resource not found', 404, 'NOT_FOUND'),
                $e instanceof ThrottleRequestsException => ApiResponse::error('Too many requests', 429, 'RATE_LIMITED'),
                $e instanceof HttpExceptionInterface => ApiResponse::error(
                    $e->getMessage() ?: 'Request failed',
                    $e->getStatusCode(),
                    match ($e->getStatusCode()) {
                        409 => 'CONFLICT',
                        403 => 'FORBIDDEN',
                        default => 'HTTP_'.$e->getStatusCode(),
                    },
                ),
                default => ApiResponse::error(
                    config('app.debug') ? $e->getMessage() : 'Internal server error',
                    500,
                    'INTERNAL_ERROR',
                ),
            };
        });
    })->create();
