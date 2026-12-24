<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InvoicePayment extends Model
{
    use BelongsToTenant, HasUuids;

    public const METHODS = ['BANK_TRANSFER', 'CARD', 'CASH', 'CHEQUE', 'UPI', 'OTHER'];

    protected $fillable = ['invoice_id', 'amount_cents', 'method', 'reference', 'paid_on', 'recorded_by', 'recorded_by_name'];

    protected $attributes = ['status' => 'SUCCEEDED'];

    protected function casts(): array
    {
        return ['amount_cents' => 'integer', 'paid_on' => 'date', 'refunded_at' => 'datetime'];
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }
}
