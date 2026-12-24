<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

/** The platform's subscription plan catalog. Not per workspace: every visitor sees the same plans. */
class Plan extends Model
{
    use HasUuids, SoftDeletes;

    protected $fillable = [
        'code', 'name', 'description', 'tier', 'interval', 'price_cents', 'currency', 'features',
        'seats', 'trial_days', 'is_public', 'status', 'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'price_cents' => 'integer',
            'features' => 'array',
            'seats' => 'integer',
            'trial_days' => 'integer',
            'is_public' => 'boolean',
            'sort_order' => 'integer',
        ];
    }
}
