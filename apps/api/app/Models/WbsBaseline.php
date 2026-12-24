<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class WbsBaseline extends Model
{
    use BelongsToTenant, HasUuids;

    public const UPDATED_AT = null;

    protected $fillable = ['plan_id', 'label', 'total_minutes', 'total_cost_cents', 'task_count', 'captured_by'];

    protected function casts(): array
    {
        return ['total_minutes' => 'integer', 'total_cost_cents' => 'integer', 'task_count' => 'integer'];
    }
}
