<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class InvoiceLine extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['invoice_id', 'position', 'description', 'quantity_centi', 'unit_cents', 'amount_cents'];

    protected function casts(): array
    {
        return ['position' => 'integer', 'quantity_centi' => 'integer', 'unit_cents' => 'integer', 'amount_cents' => 'integer'];
    }

    /** quantity (hundredths) × unit price, rounded half-up to the cent. */
    public static function amount(int $quantityCenti, int $unitCents): int
    {
        return intdiv($quantityCenti * $unitCents + 50, 100);
    }
}
