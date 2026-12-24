<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class PayComponent extends Model
{
    use BelongsToTenant, HasUuids;

    public const TYPES = ['EARNING', 'DEDUCTION', 'EMPLOYER_CONTRIBUTION'];

    public const CALCULATIONS = ['FIXED_AMOUNT', 'PERCENT_OF_BASE', 'PER_HOUR'];

    protected $fillable = ['key', 'name', 'description', 'type', 'calculation', 'amount_cents', 'percent_bp', 'taxable', 'is_active', 'sort_order'];

    protected $attributes = ['taxable' => true, 'is_active' => true, 'sort_order' => 0];

    protected function casts(): array
    {
        return ['amount_cents' => 'integer', 'percent_bp' => 'integer', 'taxable' => 'boolean', 'is_active' => 'boolean', 'sort_order' => 'integer'];
    }
}
