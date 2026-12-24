<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class PayslipLine extends Model
{
    use BelongsToTenant, HasUuids;

    public $timestamps = false;

    protected $fillable = ['payslip_id', 'component_id', 'component_key', 'component_name', 'type', 'calculation', 'quantity_minutes', 'rate_cents', 'percent_bp', 'amount_cents', 'sort_order'];

    protected function casts(): array
    {
        return ['quantity_minutes' => 'integer', 'rate_cents' => 'integer', 'percent_bp' => 'integer', 'amount_cents' => 'integer', 'sort_order' => 'integer'];
    }
}
