<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Roles are created by seeders and admin tooling for an explicit tenant, so
 * this model is not globally tenant-scoped; every query filters tenant_id.
 */
class Role extends Model
{
    use HasUuids, SoftDeletes;

    protected $fillable = ['tenant_id', 'name', 'slug', 'is_system'];

    protected function casts(): array
    {
        return ['is_system' => 'boolean'];
    }

    public function permissions(): BelongsToMany
    {
        return $this->belongsToMany(Permission::class, 'role_permission');
    }
}
