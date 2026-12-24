<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class LeaveType extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['name', 'code', 'color', 'is_paid', 'allow_half_day', 'requires_approval', 'tracks_balance', 'yearly_allowance_halves', 'negative_cap_halves', 'is_active'];

    protected $attributes = ['is_paid' => true, 'allow_half_day' => true, 'requires_approval' => true, 'tracks_balance' => true, 'yearly_allowance_halves' => 0, 'negative_cap_halves' => 0, 'is_active' => true];

    protected function casts(): array
    {
        return [
            'is_paid' => 'boolean', 'allow_half_day' => 'boolean', 'requires_approval' => 'boolean',
            'tracks_balance' => 'boolean', 'is_active' => 'boolean',
            'yearly_allowance_halves' => 'integer', 'negative_cap_halves' => 'integer',
        ];
    }
}
