<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Interview extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];

    public const TYPES = ['PANEL', 'TECHNICAL', 'HR', 'CULTURE'];

    protected $fillable = ['candidate_id', 'interviewer_id', 'interviewer_name', 'scheduled_at', 'duration_mins', 'type', 'location'];

    protected $attributes = ['status' => 'SCHEDULED', 'type' => 'PANEL', 'duration_mins' => 60];

    protected function casts(): array
    {
        return ['scheduled_at' => 'datetime', 'duration_mins' => 'integer', 'rating' => 'integer'];
    }

    public function candidate(): BelongsTo
    {
        return $this->belongsTo(Candidate::class);
    }
}
