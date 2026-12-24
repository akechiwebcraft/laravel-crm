<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Invoice extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE'];

    /** States that still expect money. */
    public const COLLECTIBLE = ['OPEN', 'UNCOLLECTIBLE'];

    protected $fillable = [
        'company_id', 'contact_id', 'deal_id', 'project_id', 'bill_to_name', 'bill_to_email', 'bill_to_address',
        'currency', 'tax_rate_bp', 'tax_label', 'discount_cents', 'issue_date', 'due_date', 'notes', 'terms', 'created_by',
    ];

    protected $attributes = [
        'status' => 'DRAFT', 'currency' => 'USD', 'tax_rate_bp' => 0, 'subtotal_cents' => 0, 'discount_cents' => 0,
        'tax_cents' => 0, 'total_cents' => 0, 'paid_cents' => 0, 'credited_cents' => 0,
    ];

    protected function casts(): array
    {
        return [
            'tax_rate_bp' => 'integer',
            'subtotal_cents' => 'integer',
            'discount_cents' => 'integer',
            'tax_cents' => 'integer',
            'total_cents' => 'integer',
            'paid_cents' => 'integer',
            'credited_cents' => 'integer',
            'issue_date' => 'date',
            'due_date' => 'date',
            'issued_at' => 'datetime',
            'paid_at' => 'datetime',
            'voided_at' => 'datetime',
        ];
    }

    public function company(): BelongsTo
    {
        return $this->belongsTo(Company::class)->withTrashed();
    }

    public function lines(): HasMany
    {
        return $this->hasMany(InvoiceLine::class)->orderBy('position');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(InvoicePayment::class)->orderBy('paid_on')->orderBy('created_at');
    }

    public function creditNotes(): HasMany
    {
        return $this->hasMany(CreditNote::class)->orderBy('created_at');
    }

    public function activity(): HasMany
    {
        return $this->hasMany(InvoiceActivity::class);
    }

    public function balanceCents(): int
    {
        return max(0, $this->total_cents - $this->paid_cents - $this->credited_cents);
    }

    public function isOverdue(): bool
    {
        return $this->status === 'OPEN' && $this->due_date !== null && $this->due_date->lt(today());
    }

    /**
     * subtotal − discount, then tax on the rest, rounded half-up to the cent.
     * Integer arithmetic only.
     */
    public function recalculate(): void
    {
        $subtotal = (int) $this->lines()->sum('amount_cents');
        $discount = min($this->discount_cents, $subtotal);
        $taxable = $subtotal - $discount;
        $tax = intdiv($taxable * $this->tax_rate_bp + 5000, 10000);

        $this->forceFill([
            'subtotal_cents' => $subtotal,
            'discount_cents' => $discount,
            'tax_cents' => $tax,
            'total_cents' => $taxable + $tax,
        ]);
    }

    /** Re-sum payments and credits from their rows (never incrementally). */
    public function resettle(): void
    {
        $this->forceFill([
            'paid_cents' => (int) $this->payments()->where('status', 'SUCCEEDED')->sum('amount_cents'),
            'credited_cents' => (int) $this->creditNotes()->where('status', 'APPLIED')->sum('amount_cents'),
        ]);
    }
}
