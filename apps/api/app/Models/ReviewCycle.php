<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ReviewCycle extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['name', 'period_start', 'period_end', 'self_due', 'manager_due'];

    protected $attributes = ['status' => 'DRAFT'];

    protected function casts(): array
    {
        return ['period_start' => 'date', 'period_end' => 'date', 'self_due' => 'date', 'manager_due' => 'date', 'opened_at' => 'datetime', 'closed_at' => 'datetime'];
    }

    public function forms(): HasMany
    {
        return $this->hasMany(ReviewForm::class, 'cycle_id');
    }
}
