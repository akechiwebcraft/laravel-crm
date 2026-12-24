<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LeaveBalance extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['user_id', 'leave_type_id', 'year', 'allocated_halves', 'carry_forward_halves', 'adjustment_halves'];

    protected $attributes = ['allocated_halves' => 0, 'carry_forward_halves' => 0, 'adjustment_halves' => 0, 'used_halves' => 0, 'pending_halves' => 0];

    protected function casts(): array
    {
        return [
            'year' => 'integer', 'allocated_halves' => 'integer', 'carry_forward_halves' => 'integer',
            'adjustment_halves' => 'integer', 'used_halves' => 'integer', 'pending_halves' => 'integer',
        ];
    }

    public function leaveType(): BelongsTo
    {
        return $this->belongsTo(LeaveType::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** Entitlement still free to request, in half-days (may be negative after an adjustment). */
    public function availableHalves(): int
    {
        return $this->allocated_halves + $this->carry_forward_halves + $this->adjustment_halves - $this->used_halves - $this->pending_halves;
    }
}
