<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Goal extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED'];

    protected $fillable = ['user_id', 'owner_name', 'parent_id', 'title', 'description', 'status', 'due_date', 'weight', 'created_by'];

    protected $attributes = ['status' => 'ACTIVE', 'progress' => 0, 'weight' => 1];

    protected function casts(): array
    {
        return ['due_date' => 'date', 'progress' => 'integer', 'weight' => 'integer'];
    }

    public function checkins(): HasMany
    {
        return $this->hasMany(GoalCheckin::class)->latest('created_at')->latest('id');
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(Goal::class, 'parent_id');
    }
}
