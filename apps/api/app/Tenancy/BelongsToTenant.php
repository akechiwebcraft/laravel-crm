<?php

namespace App\Tenancy;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * Tenant scoping for every tenant-owned model.
 *
 * Fails closed: with no tenant resolved for the request, every query returns
 * nothing rather than every tenant's rows. New rows are stamped with the
 * current tenant automatically.
 */
trait BelongsToTenant
{
    protected static function bootBelongsToTenant(): void
    {
        static::addGlobalScope('tenant', function (Builder $query): void {
            $tenantId = app(CurrentTenant::class)->id();
            $column = $query->getModel()->getTable().'.tenant_id';

            if ($tenantId === null) {
                $query->whereRaw('1 = 0');
            } else {
                $query->where($column, $tenantId);
            }
        });

        static::creating(function (Model $model): void {
            if (empty($model->tenant_id)) {
                $model->tenant_id = app(CurrentTenant::class)->id();
            }
        });
    }
}
