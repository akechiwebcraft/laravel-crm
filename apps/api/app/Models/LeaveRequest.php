<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LeaveRequest extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];

    protected $fillable = ['user_id', 'owner_name', 'leave_type_id', 'start_date', 'end_date', 'half_day', 'days_halves', 'reason'];

    protected $attributes = ['status' => 'PENDING', 'half_day' => false];

    protected function casts(): array
    {
        return [
            'start_date' => 'date', 'end_date' => 'date', 'half_day' => 'boolean', 'days_halves' => 'integer',
            'decided_at' => 'datetime', 'cancelled_at' => 'datetime',
        ];
    }

    public function leaveType(): BelongsTo
    {
        return $this->belongsTo(LeaveType::class);
    }
}
