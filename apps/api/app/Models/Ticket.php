<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Ticket extends Model
{
    use BelongsToTenant, HasUuids;

    public const STATUSES = ['OPEN', 'PENDING', 'RESOLVED', 'CLOSED'];

    public const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

    protected $fillable = ['number', 'reporter_id', 'reporter_name', 'subject', 'body', 'status', 'priority', 'category_id', 'assignee_id', 'assignee_name', 'tags'];

    protected $attributes = ['status' => 'OPEN', 'priority' => 'MEDIUM'];

    protected function casts(): array
    {
        return [
            'number' => 'integer',
            'tags' => 'array',
            'first_response_at' => 'datetime',
            'resolved_at' => 'datetime',
            'closed_at' => 'datetime',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(TicketCategory::class);
    }

    public function comments(): HasMany
    {
        return $this->hasMany(TicketComment::class);
    }

    public function activity(): HasMany
    {
        return $this->hasMany(TicketActivity::class);
    }
}
