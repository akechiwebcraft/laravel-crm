<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class UserPermissionOverride extends Model
{
    use HasUuids;

    protected $fillable = ['tenant_id', 'user_id', 'permission_key', 'effect', 'reason', 'expires_at'];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime'];
    }
}
