<?php

namespace App\Models;

use App\Tenancy\BelongsToTenant;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CrmActivity extends Model
{
    use BelongsToTenant, HasUuids;

    public const TYPES = ['call', 'email', 'meeting', 'note', 'task'];

    public const DIRECTIONS = ['inbound', 'outbound'];

    /** related_type => [model class, permission needed to see that record] */
    public const RELATED = [
        'lead' => [Lead::class, 'crm.lead.read'],
        'contact' => [Contact::class, 'crm.contact.read'],
        'company' => [Company::class, 'crm.company.read'],
    ];

    protected $fillable = ['type', 'subject', 'detail', 'direction', 'status', 'related_type', 'related_id', 'related_name', 'due_at', 'completed_at', 'owner_id', 'created_by'];

    protected function casts(): array
    {
        return ['due_at' => 'datetime', 'completed_at' => 'datetime'];
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function isOverdue(): bool
    {
        return $this->status === 'scheduled' && $this->due_at !== null && $this->due_at->isPast();
    }
}
