<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Project extends Model
{
    use BelongsToTenant, HasFactory, HasUuids, SoftDeletes;

    public const STATUSES = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'AT_RISK', 'COMPLETED', 'CANCELLED'];

    public const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

    protected $fillable = [
        'name', 'code', 'client_id', 'client_name', 'description', 'status', 'priority', 'progress',
        'budget_cents', 'currency', 'start_date', 'due_date', 'is_internal', 'created_by',
    ];

    protected $attributes = ['status' => 'PLANNING', 'priority' => 'MEDIUM', 'progress' => 0, 'currency' => 'USD', 'is_internal' => false];

    protected function casts(): array
    {
        return [
            'progress' => 'integer',
            'budget_cents' => 'integer',
            'is_internal' => 'boolean',
            'start_date' => 'date',
            'due_date' => 'date',
            'archived_at' => 'datetime',
        ];
    }

    public function members(): HasMany
    {
        return $this->hasMany(ProjectMember::class);
    }

    public function comments(): HasMany
    {
        return $this->hasMany(ProjectComment::class);
    }

    public function tasks(): HasMany
    {
        return $this->hasMany(Task::class);
    }
}
