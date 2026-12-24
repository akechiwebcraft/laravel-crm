<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class WbsMilestone extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['plan_id', 'name', 'due_date', 'sort_order'];

    protected function casts(): array
    {
        return ['due_date' => 'date', 'sort_order' => 'integer'];
    }
}
