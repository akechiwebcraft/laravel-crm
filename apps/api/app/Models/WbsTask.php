<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class WbsTask extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'DONE', 'BLOCKED'];

    protected $fillable = ['plan_id', 'milestone_id', 'parent_id', 'wbs_code', 'name', 'owner_id', 'owner_name', 'status', 'minutes', 'cost_cents', 'start_date', 'end_date', 'sort_order'];

    protected $attributes = ['status' => 'NOT_STARTED', 'minutes' => 0, 'cost_cents' => 0, 'sort_order' => 0];

    protected function casts(): array
    {
        return ['minutes' => 'integer', 'cost_cents' => 'integer', 'start_date' => 'date', 'end_date' => 'date', 'sort_order' => 'integer'];
    }
}
