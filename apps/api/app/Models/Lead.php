<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Lead extends Model
{
    use BelongsToTenant, HasFactory, HasUuids, SoftDeletes;

    public const STATUSES = ['NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'CONVERTED'];

    protected $fillable = [
        'name', 'company', 'title', 'email', 'phone', 'status', 'source', 'owner_name',
        'score', 'value_cents', 'currency', 'tags', 'custom_fields', 'created_by',
    ];

    protected $attributes = ['status' => 'NEW'];

    protected function casts(): array
    {
        return [
            'score' => 'integer',
            'value_cents' => 'integer',
            'tags' => 'array',
            'custom_fields' => 'array',
            'last_activity_at' => 'datetime',
        ];
    }
}
