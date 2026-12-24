<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class WbsDependency extends Model
{
    use BelongsToTenant, HasUuids;

    public const UPDATED_AT = null;

    public const TYPES = ['FS', 'SS', 'FF', 'SF'];

    protected $fillable = ['plan_id', 'from_task_id', 'to_task_id', 'type'];
}
