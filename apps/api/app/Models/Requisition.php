<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Requisition extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['DRAFT', 'OPEN', 'ON_HOLD', 'CLOSED', 'CANCELLED'];

    public const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

    protected $fillable = ['title', 'department_id', 'location', 'headcount', 'status', 'priority', 'description', 'salary_min_cents', 'salary_max_cents', 'currency', 'hiring_manager_id', 'hiring_manager_name'];

    protected $attributes = ['status' => 'OPEN', 'priority' => 'MEDIUM', 'headcount' => 1, 'currency' => 'USD'];

    protected function casts(): array
    {
        return ['headcount' => 'integer', 'salary_min_cents' => 'integer', 'salary_max_cents' => 'integer', 'closed_at' => 'datetime'];
    }

    public function candidates(): HasMany
    {
        return $this->hasMany(Candidate::class);
    }

    public function department(): BelongsTo
    {
        return $this->belongsTo(Department::class);
    }
}
