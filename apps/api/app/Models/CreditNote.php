<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CreditNote extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['number', 'invoice_id', 'amount_cents', 'reason', 'created_by', 'created_by_name'];

    protected $attributes = ['status' => 'APPLIED'];

    protected function casts(): array
    {
        return ['amount_cents' => 'integer', 'voided_at' => 'datetime'];
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }
}
