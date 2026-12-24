<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class LearningItem extends Model
{
    use BelongsToTenant, HasUuids;

    public const TYPES = ['COURSE', 'BOOK', 'CERTIFICATION', 'MENTORING', 'OTHER'];

    public const STATUSES = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'];

    protected $fillable = ['user_id', 'title', 'type', 'url', 'skill', 'status', 'progress', 'duration_hours', 'due_date', 'assigned_by', 'assigned_by_name'];

    protected $attributes = ['type' => 'COURSE', 'status' => 'NOT_STARTED', 'progress' => 0];

    protected function casts(): array
    {
        return ['progress' => 'integer', 'duration_hours' => 'integer', 'due_date' => 'date', 'completed_at' => 'datetime'];
    }
}
