<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PayrollRun extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['DRAFT', 'CALCULATED', 'APPROVED', 'PAID', 'CANCELLED'];

    protected $fillable = ['reference', 'period_start', 'period_end', 'pay_date', 'frequency', 'currency', 'note', 'created_by'];

    protected $attributes = ['status' => 'DRAFT', 'frequency' => 'MONTHLY'];

    protected function casts(): array
    {
        return [
            'period_start' => 'date', 'period_end' => 'date', 'pay_date' => 'date',
            'employee_count' => 'integer', 'gross_cents' => 'integer', 'deductions_cents' => 'integer', 'net_cents' => 'integer',
            'employer_cost_cents' => 'integer', 'total_minutes' => 'integer', 'skipped' => 'array', 'warnings' => 'array',
            'calculated_at' => 'datetime', 'approved_at' => 'datetime', 'paid_at' => 'datetime', 'cancelled_at' => 'datetime',
        ];
    }

    public function payslips(): HasMany
    {
        return $this->hasMany(Payslip::class, 'run_id')->orderBy('employee_name');
    }
}
