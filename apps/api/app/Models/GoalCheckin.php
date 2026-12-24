<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class GoalCheckin extends Model
{
    use BelongsToTenant, HasUuids;

    public const UPDATED_AT = null;

    protected $fillable = ['goal_id', 'author_id', 'author_name', 'progress', 'note'];

    protected function casts(): array
    {
        return ['progress' => 'integer'];
    }
}
