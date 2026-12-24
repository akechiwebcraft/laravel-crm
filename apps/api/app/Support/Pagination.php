<?php

namespace App\Support;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * Offset pagination, same algorithm as the Node project's
 * packages/common pagination helpers: page >= 1, pageSize clamped to 1..100,
 * default 20, and the same meta shape.
 */
final class Pagination
{
    public const DEFAULT_PAGE_SIZE = 20;

    public const MAX_PAGE_SIZE = 100;

    /**
     * Sort param format: `field` (asc) or `-field` (desc). Unknown fields fall
     * back to `-createdAt` instead of erroring.
     *
     * @param  array<string, string>  $sortable  wire field => column
     */
    public static function applySort(Builder $query, ?string $sort, array $sortable): Builder
    {
        $desc = $sort !== null && str_starts_with($sort, '-');
        $field = $desc ? substr((string) $sort, 1) : $sort;

        if ($field === null || ! isset($sortable[$field])) {
            return $query->orderByDesc('created_at')->orderByDesc('id');
        }

        return $query->orderBy($sortable[$field], $desc ? 'desc' : 'asc')->orderBy('id');
    }

    /**
     * @param  callable(mixed): mixed  $transform
     * @return array{0: list<mixed>, 1: array<string, int|bool>}
     */
    public static function paginate(Builder $query, Request $request, callable $transform): array
    {
        $page = max(1, (int) $request->query('page', 1));
        $pageSize = min(self::MAX_PAGE_SIZE, max(1, (int) $request->query('pageSize', self::DEFAULT_PAGE_SIZE)));

        $totalItems = (clone $query)->reorder()->count();
        $items = $query->skip(($page - 1) * $pageSize)->take($pageSize)->get()->map($transform)->all();
        $totalPages = (int) ceil($totalItems / $pageSize);

        return [$items, [
            'page' => $page,
            'pageSize' => $pageSize,
            'totalItems' => $totalItems,
            'totalPages' => $totalPages,
            'hasNextPage' => $page < $totalPages,
            'hasPreviousPage' => $page > 1,
        ]];
    }
}
