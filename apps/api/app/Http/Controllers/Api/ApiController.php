<?php

namespace App\Http\Controllers\Api;

use App\Audit\AuditLogger;
use App\Authorization\GrantResolver;
use App\Http\Controllers\Controller;
use App\Tenancy\CurrentTenant;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;
use Symfony\Component\HttpKernel\Exception\ConflictHttpException;

/**
 * Shared plumbing for every tenant-scoped resource controller.
 *
 * Laravel caches controller instances on the route, so nothing
 * request-specific (tenant, request, user) may be captured in a constructor:
 * under a long-running server it would leak into the next request. Both are
 * resolved on each use instead.
 */
abstract class ApiController extends Controller
{
    private const DEFAULTED = ['currency', 'progress', 'probability', 'status', 'type', 'role', 'is_internal', 'employment_type', 'allocation_pct', 'billable'];

    public function __construct(protected readonly AuditLogger $audit) {}

    protected function tenantId(): ?string
    {
        return app(CurrentTenant::class)->id();
    }

    /**
     * Wire (camelCase) => column map. Only keys present in the validated
     * payload are copied, so PATCH leaves untouched fields alone.
     * `status`, `priority`, `type`, `role` and `currency` are upper-cased.
     *
     * Columns in DEFAULTED are NOT NULL with a database default; forms send
     * null for a cleared field, which here means "default / unchanged".
     *
     * @param  array<string, mixed>  $validated
     * @param  array<string, string>  $map
     * @return array<string, mixed>
     */
    protected function toColumns(array $validated, array $map): array
    {
        $columns = [];
        foreach ($map as $wire => $column) {
            if (array_key_exists($wire, $validated)) {
                if ($validated[$wire] === null && in_array($column, self::DEFAULTED, true)) {
                    continue;
                }
                $columns[$column] = $validated[$wire];
            }
        }
        foreach (['status', 'priority', 'type', 'role', 'currency', 'employment_type'] as $upper) {
            if (isset($columns[$upper])) {
                // "on-leave" / "on leave" / "on_leave" all mean ON_LEAVE.
                $columns[$upper] = strtoupper(preg_replace('/[\s-]+/', '_', $columns[$upper]));
            }
        }

        return $columns;
    }

    /**
     * Optimistic lock: when the client sends `expectedUpdatedAt`, refuse the
     * write with 409 if the row changed since that client read it.
     */
    protected function assertNotStale(Model $model, Request $request): void
    {
        $expected = $request->input('expectedUpdatedAt');
        if ($expected === null) {
            return;
        }
        if ($model->updated_at?->toIso8601String() !== Carbon::parse($expected)->toIso8601String()) {
            throw new ConflictHttpException('This record was changed by someone else. Reload and try again.');
        }
    }

    /**
     * Case-insensitive contains-search across columns. MySQL's default
     * collations are case-insensitive already; LOWER() keeps SQLite (tests)
     * consistent.
     *
     * @param  list<string>  $columns
     */
    protected function applySearch(Builder $query, ?string $search, array $columns): void
    {
        $search = trim((string) $search);
        if ($search === '') {
            return;
        }
        // `!` as the LIKE escape char behaves the same on MySQL and SQLite
        // (a backslash literal does not).
        $needle = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%';
        $query->where(function (Builder $q) use ($columns, $needle) {
            foreach ($columns as $column) {
                $q->orWhereRaw("LOWER({$column}) LIKE ? ESCAPE '!'", [$needle]);
            }
        });
    }

    /** @return array<string, list<string>> which fields the request touched (never their values) */
    protected function auditMeta(Request $request): array
    {
        return ['fields' => array_keys($request->except(['expectedUpdatedAt']))];
    }

    /** Validation rule: a live row of `$table` in the caller's own tenant. */
    protected function inTenant(string $table): Exists
    {
        $rule = Rule::exists($table, 'id')->where('tenant_id', $this->tenantId());

        return in_array($table, ['companies', 'contacts', 'leads', 'deals', 'projects', 'tasks', 'employees'], true)
            ? $rule->whereNull('deleted_at')
            : $rule;
    }

    /** Validation rule: an active member of the caller's tenant. */
    protected function tenantMember(): Exists
    {
        return Rule::exists('tenant_user', 'user_id')
            ->where('tenant_id', $this->tenantId())
            ->where('status', 'active');
    }

    /** Does the caller hold $permission in the current tenant? For checks finer than the route's. */
    protected function allows(string $permission): bool
    {
        $user = request()->user();
        $tenantId = $this->tenantId();

        return $user !== null && $tenantId !== null
            && app(GrantResolver::class)->can($user->getKey(), $tenantId, $permission);
    }

    protected static function date(?\DateTimeInterface $value): ?string
    {
        return $value?->format('Y-m-d');
    }
}
