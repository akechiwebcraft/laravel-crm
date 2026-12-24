<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class Contact extends Model
{
    use BelongsToTenant, HasFactory, HasUuids, SoftDeletes;

    public const STATUSES = ['ACTIVE', 'INACTIVE', 'LEAD'];

    protected $fillable = [
        'first_name', 'last_name', 'name', 'email', 'phone', 'title', 'company', 'company_id',
        'owner_name', 'status', 'tags', 'avatar_url', 'custom_fields', 'created_by',
    ];

    protected $attributes = ['status' => 'ACTIVE'];

    protected function casts(): array
    {
        return [
            'tags' => 'array',
            'custom_fields' => 'array',
            'last_activity_at' => 'datetime',
        ];
    }

    public function companyRef(): BelongsTo
    {
        return $this->belongsTo(Company::class, 'company_id');
    }

    /** Keep the composed display name in step with first/last name. */
    protected static function booted(): void
    {
        static::saving(function (Contact $contact): void {
            if ($contact->isDirty(['first_name', 'last_name']) || empty($contact->name)) {
                $composed = trim(($contact->first_name ?? '').' '.($contact->last_name ?? ''));
                if ($composed !== '') {
                    $contact->name = $composed;
                }
            }
        });
    }
}
