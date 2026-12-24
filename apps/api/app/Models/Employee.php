<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Employee extends Model
{
    use BelongsToTenant, HasFactory, HasUuids, SoftDeletes;

    public const STATUSES = ['ACTIVE', 'ON_LEAVE', 'NOTICE', 'INACTIVE'];

    public const EMPLOYMENT_TYPES = ['FULL_TIME', 'PART_TIME', 'CONTRACTOR', 'INTERN'];

    protected $fillable = [
        'user_id', 'first_name', 'last_name', 'name', 'email', 'phone', 'title', 'department_id', 'location',
        'employment_type', 'status', 'manager_id', 'manager_name', 'allocation_pct', 'billable', 'joined_at', 'created_by',
    ];

    protected $attributes = ['employment_type' => 'FULL_TIME', 'status' => 'ACTIVE', 'allocation_pct' => 0, 'billable' => true];

    protected function casts(): array
    {
        return [
            'allocation_pct' => 'integer',
            'billable' => 'boolean',
            'rating' => 'float',
            'joined_at' => 'date',
        ];
    }

    protected static function booted(): void
    {
        // `name` is the display name; fill it from first/last when not given.
        static::saving(function (Employee $e) {
            if (blank($e->name)) {
                $e->name = trim(($e->first_name ?? '').' '.($e->last_name ?? ''));
            }
        });
    }

    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }

    public function jobRole(): BelongsTo
    {
        return $this->belongsTo(JobRole::class);
    }

    public function manager(): BelongsTo
    {
        return $this->belongsTo(Employee::class, 'manager_id');
    }

    public function reports(): HasMany
    {
        return $this->hasMany(Employee::class, 'manager_id');
    }

    public function skills(): HasMany
    {
        return $this->hasMany(EmployeeSkill::class)->orderBy('name');
    }

    public function reviews(): HasMany
    {
        return $this->hasMany(EmployeeReview::class);
    }

    public function feedback(): HasMany
    {
        return $this->hasMany(EmployeeFeedback::class);
    }

    public function timeline(): HasMany
    {
        return $this->hasMany(EmployeeTimelineEvent::class);
    }
}
