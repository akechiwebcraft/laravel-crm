<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EmployeeCompensation extends Model
{
    use BelongsToTenant, HasUuids;

    protected $table = 'employee_compensations';

    public const FREQUENCIES = ['WEEKLY', 'BIWEEKLY', 'SEMIMONTHLY', 'MONTHLY'];

    protected $fillable = ['employee_id', 'employee_name', 'base_annual_cents', 'hourly_rate_cents', 'currency', 'pay_frequency', 'effective_from', 'effective_to', 'note'];

    protected $attributes = ['pay_frequency' => 'MONTHLY'];

    protected function casts(): array
    {
        return ['base_annual_cents' => 'integer', 'hourly_rate_cents' => 'integer', 'effective_from' => 'date', 'effective_to' => 'date'];
    }

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class);
    }
}
