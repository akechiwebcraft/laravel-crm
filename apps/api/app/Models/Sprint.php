<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Sprint extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['PLANNED', 'ACTIVE', 'COMPLETED'];

    protected $fillable = ['project_id', 'name', 'goal', 'status', 'start_date', 'end_date'];

    protected $attributes = ['status' => 'PLANNED'];

    protected function casts(): array
    {
        return ['start_date' => 'date', 'end_date' => 'date'];
    }

    public function tasks(): HasMany
    {
        return $this->hasMany(Task::class);
    }
}
