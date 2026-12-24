<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;

/**
 * The standard envelope every endpoint returns:
 * { success, message, data, errors, meta }.
 */
final class ApiResponse
{
    public static function ok(mixed $data = null, string $message = 'OK', array $meta = [], int $status = 200): JsonResponse
    {
        return response()->json([
            'success' => true,
            'message' => $message,
            'data' => $data,
            'errors' => null,
            'meta' => (object) $meta,
        ], $status);
    }

    public static function created(mixed $data, string $message = 'Created'): JsonResponse
    {
        return self::ok($data, $message, [], 201);
    }

    /**
     * @param  list<array{code: string, message: string, field?: string}>|null  $errors
     */
    public static function error(string $message, int $status, string $code, ?array $errors = null): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => $message,
            'data' => null,
            'errors' => $errors ?? [['code' => $code, 'message' => $message]],
            'meta' => (object) [],
        ], $status);
    }
}
