<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;

class Offer extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['candidate_id', 'base_salary_cents', 'currency', 'start_date', 'expires_on', 'notes'];

    protected $attributes = ['status' => 'DRAFT'];

    protected function casts(): array
    {
        return ['base_salary_cents' => 'integer', 'start_date' => 'date', 'expires_on' => 'date', 'extended_at' => 'datetime', 'decided_at' => 'datetime'];
    }
}
