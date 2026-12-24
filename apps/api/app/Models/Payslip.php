<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Payslip extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = [
        'run_id', 'employee_id', 'user_id', 'employee_name', 'currency', 'compensation_id', 'base_annual_cents', 'base_cents',
        'minutes_worked', 'billable_minutes', 'gross_cents', 'deductions_cents', 'net_cents', 'employer_cost_cents',
    ];

    protected $attributes = ['status' => 'DRAFT'];

    protected function casts(): array
    {
        return [
            'base_annual_cents' => 'integer', 'base_cents' => 'integer', 'minutes_worked' => 'integer', 'billable_minutes' => 'integer',
            'gross_cents' => 'integer', 'deductions_cents' => 'integer', 'net_cents' => 'integer', 'employer_cost_cents' => 'integer',
        ];
    }

    public function run(): BelongsTo
    {
        return $this->belongsTo(PayrollRun::class, 'run_id');
    }

    public function lines(): HasMany
    {
        return $this->hasMany(PayslipLine::class)->orderBy('sort_order');
    }
}
