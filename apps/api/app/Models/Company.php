<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Company extends Model
{
    use BelongsToTenant, HasFactory, HasUuids, SoftDeletes;

    public const STATUSES = ['PROSPECT', 'CUSTOMER', 'PARTNER', 'CHURNED'];

    protected $fillable = [
        'name', 'domain', 'website', 'industry', 'size', 'location', 'owner_name', 'status',
        'annual_revenue_cents', 'currency', 'tags', 'custom_fields', 'created_by',
    ];

    protected $attributes = ['status' => 'PROSPECT'];

    protected function casts(): array
    {
        return [
            'annual_revenue_cents' => 'integer',
            'tags' => 'array',
            'custom_fields' => 'array',
            'last_activity_at' => 'datetime',
        ];
    }

    public function contacts(): HasMany
    {
        return $this->hasMany(Contact::class);
    }
}
