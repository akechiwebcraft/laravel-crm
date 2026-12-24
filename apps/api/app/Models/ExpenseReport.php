<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ExpenseReport extends Model
{
    use BelongsToTenant, HasUuids;

    protected $guarded = ['id', 'tenant_id'];

    public const STATUSES = ['DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'REIMBURSED'];

    protected $attributes = ['status' => 'DRAFT', 'total_cents' => 0];

    protected function casts(): array
    {
        return ['total_cents' => 'integer', 'submitted_at' => 'datetime', 'decided_at' => 'datetime', 'reimbursed_at' => 'datetime'];
    }

    public function items(): HasMany
    {
        return $this->hasMany(ExpenseItem::class, 'report_id')->orderBy('expense_date');
    }
}
