<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReviewForm extends Model
{
    use BelongsToTenant, HasUuids;

    protected $fillable = ['cycle_id', 'subject_id', 'subject_name', 'reviewer_id', 'reviewer_name', 'type'];

    protected $attributes = ['status' => 'PENDING'];

    protected function casts(): array
    {
        return ['rating' => 'integer', 'submitted_at' => 'datetime'];
    }

    public function cycle(): BelongsTo
    {
        return $this->belongsTo(ReviewCycle::class, 'cycle_id');
    }
}
