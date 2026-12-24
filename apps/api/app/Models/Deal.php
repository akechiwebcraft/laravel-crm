<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Deal extends Model
{
    use BelongsToTenant, HasFactory, HasUuids, SoftDeletes;

    protected $fillable = [
        'name', 'company_id', 'account', 'contact_name', 'amount_cents', 'currency', 'probability',
        'owner_id', 'owner_name', 'source', 'expected_close_date',
    ];

    protected $attributes = ['status' => 'OPEN', 'currency' => 'USD', 'probability' => 0];

    protected function casts(): array
    {
        return [
            'amount_cents' => 'integer',
            'probability' => 'integer',
            'expected_close_date' => 'date',
            'won_at' => 'datetime',
            'lost_at' => 'datetime',
        ];
    }

    public function activities(): HasMany
    {
        return $this->hasMany(DealActivity::class);
    }
}
